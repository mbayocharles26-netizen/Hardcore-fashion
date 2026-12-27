import csv
import logging
import mimetypes
from datetime import timedelta
from decimal import Decimal
from django.db import transaction

from django.contrib.auth.models import User
from django.db.models import Count, F, Q, Sum
from django.db.models.functions import TruncDay, TruncMonth
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import permissions, serializers, status
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import AdminProfile, ArchiveMedia, ArchiveMediaAsset, Category, CurrencyRate, Order, OrderItem, Product, ProductImage, Shipment
from .invoice_pdf import build_invoice_pdf


SALE_STATUSES = ('processing', 'shipped', 'delivered')
logger = logging.getLogger(__name__)


def _is_admin(user):
    profile = getattr(user, 'admin_profile', None)
    return bool(user and user.is_authenticated and profile and profile.is_active)


class IsPlatformAdmin(permissions.BasePermission):
    def has_permission(self, request, view):
        return _is_admin(request.user)


class IsSuperAdmin(IsPlatformAdmin):
    """Restrict destructive platform-level workflows to super administrators."""

    def has_permission(self, request, view):
        profile = getattr(request.user, 'admin_profile', None)
        return bool(
            super().has_permission(request, view)
            and profile.role == AdminProfile.ROLE_SUPER_ADMIN
        )


class ProductAdminSerializer(serializers.ModelSerializer):
    category_name = serializers.CharField(source='category.name', read_only=True)
    image_url = serializers.SerializerMethodField()
    images = serializers.SerializerMethodField()

    class Meta:
        model = Product
        fields = [
            'id', 'name', 'slug', 'description', 'price', 'stock', 'image',
            'image_url', 'images', 'is_featured', 'is_active', 'category', 'category_name',
            'shipping_days', 'created_at', 'updated_at',
        ]

    def get_image_url(self, obj):
        if not obj.image:
            return ''
        request = self.context.get('request')
        url = obj.image.url
        return request.build_absolute_uri(url) if request else url

    def get_images(self, obj):
        request = self.context.get('request')
        urls = []
        if obj.image:
            url = obj.image.url
            urls.append(request.build_absolute_uri(url) if request else url)
        for gallery_image in obj.gallery_images.all():
            url = gallery_image.image.url
            urls.append(request.build_absolute_uri(url) if request else url)
        return urls


def _get_product_uploads(request):
    uploads = request.FILES.getlist('images')
    if not uploads and request.FILES.get('image'):
        uploads = [request.FILES['image']]
    if len(uploads) > 4:
        raise serializers.ValidationError({'images': 'Upload no more than four images per product.'})
    image_field = serializers.ImageField()
    for upload in uploads:
        image_field.run_validation(upload)
    return uploads


def _replace_product_images(product, uploads):
    if not uploads:
        return
    product.gallery_images.all().delete()
    product.image = uploads[0]
    product.save(update_fields=['image', 'updated_at'])
    for index, upload in enumerate(uploads[1:], start=1):
        ProductImage.objects.create(product=product, image=upload, sort_order=index)


class CategoryAdminSerializer(serializers.ModelSerializer):
    product_count = serializers.SerializerMethodField()

    class Meta:
        model = Category
        fields = ['id', 'name', 'slug', 'description', 'product_count']

    def get_product_count(self, obj):
        return obj.product_count if hasattr(obj, 'product_count') else obj.products.count()


class ArchiveMediaAdminSerializer(serializers.ModelSerializer):
    image_url = serializers.SerializerMethodField()
    video_url = serializers.SerializerMethodField()
    media_items = serializers.SerializerMethodField()
    media_type = serializers.ReadOnlyField()

    class Meta:
        model = ArchiveMedia
        fields = ['id', 'title', 'caption', 'image', 'video', 'image_url', 'video_url',
                  'media_type', 'media_items', 'is_muted', 'is_featured', 'is_active', 'created_at']
        read_only_fields = ['id', 'image_url', 'video_url', 'media_type', 'created_at']

    def validate(self, attrs):
        image = attrs.get('image', getattr(self.instance, 'image', None))
        video = attrs.get('video', getattr(self.instance, 'video', None))
        if bool(image) == bool(video):
            raise serializers.ValidationError('Upload exactly one image or video.')
        return attrs

    def get_image_url(self, obj):
        return self._url(obj.image)

    def get_video_url(self, obj):
        return self._url(obj.video)

    def get_media_items(self, obj):
        media_items = []
        if obj.image or obj.video:
            media_items.append({
                'media_type': obj.media_type,
                'image_url': self._url(obj.image),
                'video_url': self._url(obj.video),
                'is_muted': obj.is_muted,
            })
        for asset in obj.assets.all():
            media_items.append({
                'media_type': asset.media_type,
                'image_url': self._url(asset.image),
                'video_url': self._url(asset.video),
                'is_muted': obj.is_muted,
            })
        return media_items

    def _url(self, field):
        if not field:
            return ''
        request = self.context.get('request')
        return request.build_absolute_uri(field.url) if request else field.url


def _archive_media_field(file):
    content_type = file.content_type or mimetypes.guess_type(file.name)[0] or ''
    return 'video' if content_type.startswith('video/') else 'image'


class AdminArchiveMediaView(APIView):
    permission_classes = [IsPlatformAdmin]
    parser_classes = [MultiPartParser, FormParser]

    def get(self, request):
        items = ArchiveMedia.objects.prefetch_related('assets').all()
        return Response(ArchiveMediaAdminSerializer(items, many=True, context={'request': request}).data)

    def post(self, request):
        files = request.FILES.getlist('media_files')
        if not files:
            files = [file for file in (request.FILES.get('image'), request.FILES.get('video')) if file]
        if not files:
            return Response({'media_files': 'Choose at least one image or video.'},
                            status=status.HTTP_400_BAD_REQUEST)
        if len(files) > 3:
            return Response({'media_files': 'Upload no more than three photos or videos per post.'},
                            status=status.HTTP_400_BAD_REQUEST)

        common_fields = {
            field: request.data[field]
            for field in ('title', 'caption', 'is_muted', 'is_featured', 'is_active')
            if field in request.data
        }
        first_field = _archive_media_field(files[0])
        serializer = ArchiveMediaAdminSerializer(
            data={**common_fields, first_field: files[0]}, context={'request': request}
        )
        serializer.is_valid(raise_exception=True)
        extra_media = []
        for file in files[1:]:
            media_field = _archive_media_field(file)
            if media_field == 'image':
                try:
                    serializers.ImageField().run_validation(file)
                except serializers.ValidationError as exc:
                    return Response({'media_files': f'{file.name}: {exc.detail}'},
                                    status=status.HTTP_400_BAD_REQUEST)
            extra_media.append((media_field, file))

        with transaction.atomic():
            item = serializer.save()
            for sort_order, (media_field, file) in enumerate(extra_media, start=1):
                asset = ArchiveMediaAsset(archive=item, sort_order=sort_order, **{media_field: file})
                asset.full_clean()
                asset.save()
        return Response(
            ArchiveMediaAdminSerializer(item, context={'request': request}).data,
            status=status.HTTP_201_CREATED,
        )


class AdminArchiveMediaDetailView(APIView):
    permission_classes = [IsPlatformAdmin]
    parser_classes = [JSONParser, MultiPartParser, FormParser]

    def patch(self, request, item_id):
        item = get_object_or_404(ArchiveMedia, pk=item_id)
        files = request.FILES.getlist('media_files')
        current_count = 1 + item.assets.count()
        if current_count + len(files) > 3:
            return Response({'media_files': 'Each archive post can contain no more than three photos or videos.'},
                            status=status.HTTP_400_BAD_REQUEST)

        new_assets = []
        for file in files:
            media_field = _archive_media_field(file)
            if media_field == 'image':
                try:
                    serializers.ImageField().run_validation(file)
                except serializers.ValidationError as exc:
                    return Response({'media_files': f'{file.name}: {exc.detail}'},
                                    status=status.HTTP_400_BAD_REQUEST)
            new_assets.append((media_field, file))

        serializer = ArchiveMediaAdminSerializer(item, data=request.data, partial=True,
                                                 context={'request': request})
        serializer.is_valid(raise_exception=True)
        with transaction.atomic():
            item = serializer.save()
            for sort_order, (media_field, file) in enumerate(new_assets, start=current_count):
                asset = ArchiveMediaAsset(archive=item, sort_order=sort_order, **{media_field: file})
                asset.full_clean()
                asset.save()
        return Response(ArchiveMediaAdminSerializer(item, context={'request': request}).data)

    def delete(self, request, item_id):
        item = get_object_or_404(ArchiveMedia, pk=item_id)
        media_fields = [item.image, item.video]
        for asset in item.assets.all():
            media_fields.extend((asset.image, asset.video))
        media_files = [field for field in media_fields if field and field.name]
        item.delete()
        for media_file in media_files:
            try:
                media_file.storage.delete(media_file.name)
            except Exception:
                logger.exception('Could not remove archive media file %s', media_file.name)
        return Response(status=status.HTTP_204_NO_CONTENT)


class AdminShipmentSerializer(serializers.ModelSerializer):
    class Meta:
        model = Shipment
        fields = ['tracking_number', 'status', 'estimated_arrival', 'current_location', 'updated_at']
        read_only_fields = ['updated_at']
        extra_kwargs = {'tracking_number': {'required': False, 'allow_blank': True}}

    def validate_tracking_number(self, value):
        if not value:
            raise serializers.ValidationError('Enter a tracking number.')
        qs = Shipment.objects.filter(tracking_number=value)
        if self.instance:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError('This tracking number is already assigned to another shipment.')
        return value


class OrderAdminSerializer(serializers.ModelSerializer):
    item_count = serializers.IntegerField(read_only=True)
    shipment = AdminShipmentSerializer(read_only=True)
    payment_reference = serializers.CharField(source='flutterwave_transaction_id', read_only=True)
    payment_proof_url = serializers.SerializerMethodField()
    customer_username = serializers.CharField(source='user.username', read_only=True, allow_null=True)

    class Meta:
        model = Order
        fields = [
            'id', 'customer_name', 'customer_email', 'customer_username', 'customer_phone',
            'customer_address', 'status', 'total_price', 'payment_currency', 'payment_amount',
            'exchange_rate_to_rwf',
            'payment_reference', 'payment_proof_url', 'order_date', 'item_count', 'shipment',
        ]

    def get_payment_proof_url(self, obj):
        try:
            return obj.payment_proof.url if obj.payment_proof else ''
        except ValueError:
            return ''


class CustomerAdminSerializer(serializers.ModelSerializer):
    customer_id = serializers.IntegerField(source='id', read_only=True)
    order_count = serializers.IntegerField(read_only=True)
    total_spent = serializers.DecimalField(max_digits=12, decimal_places=2, read_only=True)
    spending_by_currency = serializers.SerializerMethodField()
    admin_role = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            'id', 'customer_id', 'username', 'email', 'is_active', 'date_joined',
            'order_count', 'total_spent', 'spending_by_currency', 'admin_role',
        ]

    def get_spending_by_currency(self, obj):
        return getattr(obj, 'spending_by_currency', [])

    def get_admin_role(self, obj):
        profile = getattr(obj, 'admin_profile', None)
        return profile.role if profile and profile.is_active else ''


class AdminDashboardView(APIView):
    permission_classes = [IsPlatformAdmin]

    def get(self, request):
        now = timezone.now()
        start = now - timedelta(days=30)
        orders = Order.objects.filter(order_date__gte=start, status__in=SALE_STATUSES)
        revenue = orders.aggregate(total=Sum('total_price')).get('total') or Decimal('0')

        top_products = (
            OrderItem.objects.filter(order__status__in=SALE_STATUSES).values('product__name')
            .annotate(revenue=Sum(F('price') * F('quantity')), quantity=Sum('quantity'))
            .order_by('-quantity')[:5]
        )
        trends = (
            orders.annotate(day=TruncDay('order_date'))
            .values('day')
            .annotate(revenue=Sum('total_price'), orders=Count('id'))
            .order_by('day')
        )

        return Response({
            'metrics': {
                'revenue': float(revenue),
                'orders': Order.objects.count(),
                'pending_orders': Order.objects.filter(status='pending').count(),
                'customers': User.objects.count(),
                'low_stock': Product.objects.filter(stock__lte=5).count(),
                'active_products': Product.objects.filter(is_active=True).count(),
            },
            'top_products': [
                {
                    'name': row['product__name'] or 'Unknown',
                    'quantity': int(row['quantity'] or 0),
                    'revenue': float(row['revenue'] or 0),
                }
                for row in top_products
            ],
            'trends': [
                {
                    'label': row['day'].strftime('%b %d'),
                    'orders': int(row['orders'] or 0),
                    'revenue': float(row['revenue'] or 0),
                }
                for row in trends
            ],
        })


class AdminProductListCreateView(APIView):
    permission_classes = [IsPlatformAdmin]
    parser_classes = [MultiPartParser, FormParser]

    def get(self, request):
        qs = Product.objects.select_related('category').prefetch_related('gallery_images').all()
        serializer = ProductAdminSerializer(qs, many=True, context={'request': request})
        return Response(serializer.data)

    def post(self, request):
        uploads = _get_product_uploads(request)
        serializer = ProductAdminSerializer(data=request.data, context={'request': request})
        serializer.is_valid(raise_exception=True)
        product = serializer.save()
        _replace_product_images(product, uploads)
        return Response(serializer.data, status=status.HTTP_201_CREATED)


class AdminProductDetailView(APIView):
    permission_classes = [IsPlatformAdmin]
    parser_classes = [MultiPartParser, FormParser]

    def patch(self, request, product_id):
        uploads = _get_product_uploads(request)
        product = get_object_or_404(Product, id=product_id)
        serializer = ProductAdminSerializer(product, data=request.data, partial=True, context={'request': request})
        serializer.is_valid(raise_exception=True)
        product = serializer.save()
        _replace_product_images(product, uploads)
        return Response(serializer.data)

    def delete(self, request, product_id):
        product = get_object_or_404(Product, id=product_id)
        product.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class AdminCategoryListCreateView(APIView):
    permission_classes = [IsPlatformAdmin]

    def get(self, request):
        qs = Category.objects.annotate(product_count=Count('products'))
        return Response(CategoryAdminSerializer(qs, many=True).data)

    def post(self, request):
        serializer = CategoryAdminSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        category = serializer.save()
        category = Category.objects.annotate(product_count=Count('products')).get(pk=category.pk)
        return Response(CategoryAdminSerializer(category).data, status=status.HTTP_201_CREATED)


class AdminCategoryDetailView(APIView):
    permission_classes = [IsPlatformAdmin]

    def patch(self, request, category_id):
        category = get_object_or_404(Category, id=category_id)
        serializer = CategoryAdminSerializer(category, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        category = serializer.save()
        category = Category.objects.annotate(product_count=Count('products')).get(pk=category.pk)
        return Response(CategoryAdminSerializer(category).data)

    def delete(self, request, category_id):
        category = get_object_or_404(Category.objects.annotate(product_count=Count('products')), id=category_id)
        if category.product_count:
            return Response(
                {'detail': 'Move or delete this category’s products before deleting the category.'},
                status=status.HTTP_409_CONFLICT,
            )
        category.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class AdminOrderListView(APIView):
    permission_classes = [IsPlatformAdmin]

    def get(self, request):
        qs = Order.objects.select_related('user').annotate(item_count=Count('items')).order_by('-order_date')
        return Response(OrderAdminSerializer(qs, many=True).data)


class AdminShipmentListView(APIView):
    permission_classes = [IsPlatformAdmin]

    def get(self, request):
        qs = (
            Order.objects.filter(status__in=['processing', 'shipped', 'delivered'])
            .select_related('user', 'shipment')
            .annotate(item_count=Count('items'))
            .order_by('-order_date')
        )
        return Response(OrderAdminSerializer(qs, many=True).data)


class AdminOrderStatusView(APIView):
    permission_classes = [IsPlatformAdmin]

    def patch(self, request, order_id):
        order = get_object_or_404(Order, id=order_id)
        status_value = request.data.get('status')
        valid_statuses = {choice[0] for choice in Order.STATUS_CHOICES}
        if status_value not in valid_statuses:
            return Response({'status': 'Invalid status.'}, status=status.HTTP_400_BAD_REQUEST)
        order.status = status_value
        order.save(update_fields=['status'])
        return Response(OrderAdminSerializer(order).data)


class AdminOrderTrackingView(APIView):
    permission_classes = [IsPlatformAdmin]

    def patch(self, request, order_id):
        order = get_object_or_404(Order, id=order_id)
        shipment = Shipment.objects.filter(order=order).first()
        serializer = AdminShipmentSerializer(shipment, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save(order=order)
        if serializer.instance.status == Shipment.STATUS_DELIVERED:
            next_order_status = 'delivered'
        elif serializer.instance.status in {Shipment.STATUS_SHIPPED, Shipment.STATUS_IN_TRANSIT}:
            next_order_status = 'shipped'
        else:
            next_order_status = 'processing'
        if order.status != next_order_status:
            order.status = next_order_status
            order.save(update_fields=['status'])
        return Response(AdminShipmentSerializer(serializer.instance).data)


class AdminInvoiceView(APIView):
    permission_classes = [IsPlatformAdmin]

    def get(self, request, order_id):
        order = get_object_or_404(Order, id=order_id)
        response = HttpResponse(
            build_invoice_pdf(order, request.build_absolute_uri('/')),
            content_type='application/pdf',
        )
        response['Content-Disposition'] = f'attachment; filename=invoice-{order.id}.pdf'
        response['Cache-Control'] = 'private, no-store'
        response['X-Content-Type-Options'] = 'nosniff'
        return response


class AdminCustomerListView(APIView):
    permission_classes = [IsPlatformAdmin]

    def get(self, request):
        customers = list(User.objects.filter(
            is_staff=False,
            is_superuser=False,
            admin_profile__isnull=True,
        ).annotate(
            order_count=Count('orders'),
            total_spent=Sum(
                'orders__total_price',
                filter=Q(orders__payment_confirmed_at__isnull=False),
            ),
        ).order_by('-date_joined'))

        spending = {}
        customer_ids = [customer.id for customer in customers]
        for order in Order.objects.filter(
            user_id__in=customer_ids,
            payment_confirmed_at__isnull=False,
        ).values(
            'user_id', 'payment_currency', 'payment_amount', 'total_price'
        ):
            currency = (order['payment_currency'] or 'RWF') if order['payment_amount'] is not None else 'RWF'
            amount = order['payment_amount'] if order['payment_amount'] is not None else order['total_price']
            currency_totals = spending.setdefault(order['user_id'], {})
            currency_totals[currency] = currency_totals.get(currency, Decimal('0')) + (amount or Decimal('0'))

        for customer in customers:
            customer.spending_by_currency = [
                {'currency': currency, 'amount': float(amount)}
                for currency, amount in sorted(spending.get(customer.id, {}).items())
            ]
        return Response(CustomerAdminSerializer(customers, many=True).data)


class AdminCustomerStatusView(APIView):
    permission_classes = [IsPlatformAdmin]

    def patch(self, request, user_id):
        is_active = request.data.get('is_active')
        if not isinstance(is_active, bool):
            return Response({'is_active': 'A true or false value is required.'}, status=status.HTTP_400_BAD_REQUEST)
        user = get_object_or_404(
            User.objects.filter(is_staff=False, is_superuser=False, admin_profile__isnull=True),
            id=user_id,
        )
        user.is_active = is_active
        user.save(update_fields=['is_active'])
        return Response(CustomerAdminSerializer(user).data)


class AdminInventoryView(APIView):
    permission_classes = [IsPlatformAdmin]

    def get(self, request):
        qs = Product.objects.select_related('category').order_by('stock', 'name')
        return Response(ProductAdminSerializer(qs, many=True, context={'request': request}).data)


class AdminInventoryExportView(APIView):
    permission_classes = [IsPlatformAdmin]

    def get(self, request):
        response = HttpResponse(content_type='text/csv')
        response['Content-Disposition'] = 'attachment; filename=inventory.csv'
        writer = csv.writer(response)
        writer.writerow(['name', 'slug', 'category', 'price', 'stock', 'is_active'])
        for product in Product.objects.select_related('category').all():
            writer.writerow([product.name, product.slug, product.category.slug, product.price, product.stock, product.is_active])
        return response


class AdminInventoryImportView(APIView):
    permission_classes = [IsPlatformAdmin]
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request):
        upload = request.FILES.get('file')
        if not upload:
            return Response({'file': 'CSV file is required.'}, status=status.HTTP_400_BAD_REQUEST)
        rows = csv.DictReader(upload.read().decode('utf-8-sig').splitlines())
        count = 0
        for row in rows:
            category = Category.objects.filter(slug=row.get('category', '')).first()
            if not category:
                continue
            Product.objects.update_or_create(
                slug=row['slug'],
                defaults={
                    'name': row['name'],
                    'category': category,
                    'description': row.get('description', ''),
                    'price': row.get('price') or 0,
                    'stock': row.get('stock') or 0,
                    'is_active': str(row.get('is_active', 'true')).lower() in {'true', '1', 'yes'},
                },
            )
            count += 1
        return Response({'imported': count})


class AdminReportsView(APIView):
    permission_classes = [IsPlatformAdmin]

    def get(self, request):
        monthly = (
            Order.objects.filter(status__in=SALE_STATUSES).annotate(month=TruncMonth('order_date'))
            .values('month')
            .annotate(revenue=Sum('total_price'), orders=Count('id'))
            .order_by('month')
        )
        product_performance = (
            OrderItem.objects.filter(order__status__in=SALE_STATUSES).values('product__name')
            .annotate(revenue=Sum(F('price') * F('quantity')), quantity=Sum('quantity'))
            .order_by('-revenue')[:10]
        )
        return Response({
            'monthly_sales': [
                {'label': row['month'].strftime('%b %Y'), 'orders': row['orders'], 'revenue': float(row['revenue'] or 0)}
                for row in monthly
            ],
            'product_performance': [
                {'name': row['product__name'] or 'Unknown', 'quantity': row['quantity'], 'revenue': float(row['revenue'] or 0)}
                for row in product_performance
            ],
        })


class AdminSettingsView(APIView):
    permission_classes = [IsPlatformAdmin]

    _defaults = {
        'branding': {'site_name': 'Hardcore Fashion Store', 'theme': 'black-gold'},
        'shipping': {'default': 'Free shipping'},
        'tax': {'enabled': False, 'rate': 0},
        'promotions': [],
        'payments': {'mobile_money': 'manual admin verification'},
    }
    # In-memory store (replace with a DB model for persistence across restarts)
    _store: dict = {}

    def _current(self):
        import copy
        base = copy.deepcopy(self._defaults)
        base.update(self._store)
        return base

    def get(self, request):
        return Response(self._current())

    def patch(self, request):
        profile = getattr(request.user, 'admin_profile', None)
        if not profile or profile.role != AdminProfile.ROLE_SUPER_ADMIN:
            return Response({'detail': 'Super admin only.'}, status=status.HTTP_403_FORBIDDEN)
        if not isinstance(request.data, dict):
            return Response({'detail': 'Expected a JSON object.'}, status=status.HTTP_400_BAD_REQUEST)
        AdminSettingsView._store.update(request.data)
        return Response(self._current())


class AdminCurrencyRatesView(APIView):
    permission_classes = [IsPlatformAdmin]

    class RateSerializer(serializers.Serializer):
        usd_to_lrd = serializers.DecimalField(
            max_digits=12, decimal_places=4, min_value=Decimal('0.0001')
        )
        usd_to_rwf = serializers.DecimalField(
            max_digits=12, decimal_places=4, min_value=Decimal('0.0001')
        )

    def get(self, request):
        rates = CurrencyRate.current()
        return Response({
            'usd_to_lrd': str(rates.usd_to_lrd),
            'usd_to_rwf': str(rates.usd_to_rwf),
            'updated_at': rates.updated_at,
        })

    def patch(self, request):
        profile = getattr(request.user, 'admin_profile', None)
        if not profile or profile.role != AdminProfile.ROLE_SUPER_ADMIN:
            return Response({'detail': 'Super admin only.'}, status=status.HTTP_403_FORBIDDEN)
        serializer = self.RateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        rates = CurrencyRate.current()
        rates.usd_to_lrd = serializer.validated_data['usd_to_lrd']
        rates.usd_to_rwf = serializer.validated_data['usd_to_rwf']
        rates.save()
        return self.get(request)


class AdminTransactionsView(APIView):
    permission_classes = [IsPlatformAdmin]

    def get(self, request):
        qs = Order.objects.order_by('-order_date')
        data = []
        for order in qs:
            try:
                proof_url = order.payment_proof.url if order.payment_proof else ''
            except ValueError:
                proof_url = ''
            data.append({
                'order_id': order.id,
                'customer_name': order.customer_name,
                'customer_email': order.customer_email,
                'payment_reference': order.flutterwave_transaction_id or '—',
                'payment_proof_url': proof_url,
                'amount': float(order.payment_amount if order.payment_amount is not None else order.total_price),
                'currency': order.payment_currency or 'RWF',
                'status': order.status,
                'date': order.order_date.strftime('%Y-%m-%d %H:%M'),
            })
        return Response(data)


class AdminTransactionActionView(APIView):
    permission_classes = [IsPlatformAdmin]

    def patch(self, request, order_id):
        order = get_object_or_404(Order, id=order_id)
        action = request.data.get('action')
        if action == 'confirm':
            newly_confirmed = order.status == 'pending'
            order.status = 'processing'
            if newly_confirmed:
                order.payment_confirmed_at = timezone.now()
                order.payment_confirmed_by_email = request.user.email or ''
        elif action == 'reject':
            newly_confirmed = False
            order.status = 'cancelled'
        else:
            return Response({'detail': 'Invalid action. Use confirm or reject.'}, status=status.HTTP_400_BAD_REQUEST)
        update_fields = ['status']
        if action == 'confirm' and newly_confirmed:
            update_fields.extend(['payment_confirmed_at', 'payment_confirmed_by_email'])
        order.save(update_fields=update_fields)
        if action == 'confirm' and newly_confirmed and order.customer_email:
            from .email_service import send_payment_receipt_email
            from django.conf import settings
            admin_email = request.user.email or settings.DEFAULT_FROM_EMAIL
            transaction.on_commit(lambda: send_payment_receipt_email(order, admin_email))
        return Response({'order_id': order.id, 'status': order.status})


class AdminCustomerOrdersView(APIView):
    permission_classes = [IsPlatformAdmin]

    def get(self, request, user_id):
        orders = Order.objects.filter(user_id=user_id).annotate(item_count=Count('items')).order_by('-order_date')
        return Response(OrderAdminSerializer(orders, many=True).data)


class AdminCustomerDeleteView(APIView):
    permission_classes = [IsPlatformAdmin]

    def delete(self, request, user_id):
        # Prevent deleting the currently logged-in admin account
        if request.user.id == user_id:
            return Response(
                {'detail': 'You cannot delete your own account.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        user = get_object_or_404(
            User.objects.filter(is_staff=False, is_superuser=False, admin_profile__isnull=True),
            id=user_id,
        )

        user.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class AdminMeView(APIView):
    permission_classes = [IsPlatformAdmin]

    def get(self, request):
        profile = request.user.admin_profile
        avatar_url = ''
        if profile.avatar:
            request_obj = request
            avatar_url = request_obj.build_absolute_uri(profile.avatar.url)
        return Response({
            'role':       profile.role,
            'username':   request.user.username,
            'email':      request.user.email,
            'avatar_url': avatar_url,
        })


class AdminAvatarView(APIView):
    permission_classes = [IsPlatformAdmin]
    parser_classes = [MultiPartParser, FormParser]

    def patch(self, request):
        profile = request.user.admin_profile
        avatar = request.FILES.get('avatar')
        if not avatar:
            return Response({'avatar': 'No file provided.'}, status=status.HTTP_400_BAD_REQUEST)
        if profile.avatar:
            profile.avatar.delete(save=False)
        profile.avatar = avatar
        profile.save(update_fields=['avatar'])
        return Response({'avatar_url': request.build_absolute_uri(profile.avatar.url)})

    def delete(self, request):
        profile = request.user.admin_profile
        if profile.avatar:
            profile.avatar.delete(save=False)
            profile.avatar = None
            profile.save(update_fields=['avatar'])
        return Response(status=status.HTTP_204_NO_CONTENT)


class AdminRefundListView(APIView):
    permission_classes = [IsPlatformAdmin]

    def get(self, request):
        from .models import Refund
        qs = Refund.objects.select_related('order', 'customer').order_by('-created_at')
        status_f = request.query_params.get('status')
        if status_f:
            qs = qs.filter(status=status_f)
        data = [{
            'id': r.id,
            'order_id': r.order_id,
            'customer': r.customer.username if r.customer else '',
            'status': r.status,
            'reason': r.reason,
            'notes': r.notes,
            'admin_note': r.admin_note,
            'created_at': r.created_at.strftime('%Y-%m-%d %H:%M'),
        } for r in qs]
        return Response(data)


class AdminRefundActionView(APIView):
    permission_classes = [IsPlatformAdmin]

    def patch(self, request, refund_id):
        from .models import Refund
        refund = get_object_or_404(Refund, id=refund_id)
        update_fields = []

        if 'status' in request.data:
            new_status = request.data.get('status')
            valid = {choice[0] for choice in Refund.STATUS_CHOICES}
            if new_status not in valid:
                return Response(
                    {'detail': f'status must be one of {sorted(valid)}.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            refund.status = new_status
            update_fields.append('status')

        if 'admin_note' in request.data:
            admin_note = request.data.get('admin_note')
            if not isinstance(admin_note, str):
                return Response(
                    {'detail': 'admin_note must be text.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            refund.admin_note = admin_note.strip()
            update_fields.append('admin_note')

        if not update_fields:
            return Response(
                {'detail': 'Provide a status or admin_note to update.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        refund.save(update_fields=[*update_fields, 'updated_at'])
        return Response({'id': refund.id, 'status': refund.status, 'admin_note': refund.admin_note})


class AdminRefundReportsView(APIView):
    permission_classes = [IsPlatformAdmin]

    def get(self, request):
        from .models import Refund
        qs = Refund.objects.all()
        total = qs.count()
        by_status = {s: qs.filter(status=s).count() for s, _ in Refund.STATUS_CHOICES}
        total_orders = Order.objects.count()
        return Response({
            'total_refunds': total,
            'refund_rate': round(total / total_orders * 100, 2) if total_orders else 0,
            'by_status': by_status,
        })
