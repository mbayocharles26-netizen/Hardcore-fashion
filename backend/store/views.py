from rest_framework import generics, permissions, serializers, status
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView
from django.contrib.auth.models import User
from django.contrib.auth.decorators import login_required
from django.shortcuts import get_object_or_404, redirect, render
from django.db.models import Q
from django.urls import reverse
from django.utils import timezone
from secrets import token_hex

from .forms import CheckoutForm
from .models import Category, Product, Order, OrderItem, Cart, CartItem, Shipment, OTPVerification, CustomerProfile, CurrencyRate
from .cart_service import get_cart
from .currency import convert_rwf_amount
from .otp import otp_hash
from .serializers_auth import VerifySignupOtpSerializer


from .serializers import (
    UserSerializer, CategorySerializer, ProductSerializer,
    OrderSerializer, CartSerializer, CartItemSerializer
)




class CurrencyRatesView(APIView):
    permission_classes = [permissions.AllowAny]

    def get(self, request):
        rates = CurrencyRate.current()
        return Response({
            'base_currency': 'RWF',
            'usd_to_lrd': str(rates.usd_to_lrd),
            'usd_to_rwf': str(rates.usd_to_rwf),
            'updated_at': rates.updated_at,
        })


class RegisterView(generics.CreateAPIView):
    queryset = User.objects.all()
    serializer_class = UserSerializer
    permission_classes = [permissions.AllowAny]

    def create(self, request, *args, **kwargs):
        otp_serializer = VerifySignupOtpSerializer(data=request.data or {})
        otp_serializer.is_valid(raise_exception=True)
        data = otp_serializer.validated_data

        password = data.get('password')
        confirm_password = data.get('confirm_password')
        if password != confirm_password:
            return Response(
                {'error': 'Passwords do not match.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        email = (data.get('email') or '').strip().lower()

        if not email or not password:
            return Response(
                {'error': 'email and password are required.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        otp = data.get('otp')
        verification = (
            OTPVerification.objects.filter(
                email__iexact=email,
                purpose=OTPVerification.PURPOSE_SIGNUP,
                verified_at__isnull=True,
            )
            .order_by('-created_at')
            .first()
        )

        if not verification:
            return Response({'otp': 'Invalid or expired OTP.'}, status=status.HTTP_400_BAD_REQUEST)

        if verification.expires_at <= timezone.now():
            verification.delete()
            return Response({'otp': 'Invalid or expired OTP.'}, status=status.HTTP_400_BAD_REQUEST)

        if verification.attempts >= 5:
            verification.delete()
            return Response({'otp': 'Too many failed attempts. Request a new OTP.'}, status=status.HTTP_400_BAD_REQUEST)

        if verification.otp_hash != otp_hash(otp):
            verification.attempts += 1
            verification.save(update_fields=['attempts'])
            return Response({'otp': 'Invalid or expired OTP.'}, status=status.HTTP_400_BAD_REQUEST)

        username = ''
        for _ in range(8):
            candidate = f'customer_{token_hex(6)}'
            if not User.objects.filter(username__iexact=candidate).exists():
                username = candidate
                break
        if not username:
            return Response({'error': 'Could not generate a username. Please try again.'}, status=status.HTTP_503_SERVICE_UNAVAILABLE)

        serializer = self.get_serializer(data={'username': username, 'email': email, 'password': password})
        serializer.is_valid(raise_exception=True)

        try:
            user = serializer.save()
            CustomerProfile.objects.get_or_create(user=user)
        except Exception:
            # Keep error response simple for frontend
            return Response(
                {'error': 'User could not be created (possibly already exists).'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        verification.verified_at = timezone.now()
        verification.save(update_fields=['verified_at'])

        return Response(UserSerializer(user).data, status=status.HTTP_201_CREATED)



class CategoryListView(generics.ListAPIView):
    queryset = Category.objects.all()
    serializer_class = CategorySerializer
    permission_classes = [permissions.AllowAny]


class ProductListView(generics.ListAPIView):
    serializer_class = ProductSerializer
    permission_classes = [permissions.AllowAny]

    def get_queryset(self):
        qs = Product.objects.filter(is_active=True).select_related('category').prefetch_related('gallery_images')
        category = self.request.query_params.get('category')
        search = self.request.query_params.get('search')
        featured = self.request.query_params.get('featured')
        limit = self.request.query_params.get('limit')
        if category:
            qs = qs.filter(category__slug=category)
        if search:
            terms = [t for t in search.split() if t]
            for term in terms:
                qs = qs.filter(
                    Q(name__icontains=term) |
                    Q(description__icontains=term) |
                    Q(category__name__icontains=term) |
                    Q(attributes__icontains=term)
                )
        if featured and featured.lower() in {'1', 'true', 'yes'}:
            qs = qs.filter(is_featured=True)
        if limit:
            try:
                qs = qs[: max(1, min(int(limit), 50))]
            except ValueError:
                pass
        return qs


class ProductDetailView(generics.RetrieveAPIView):
    queryset = Product.objects.prefetch_related('gallery_images').all()
    serializer_class = ProductSerializer
    lookup_field = 'slug'
    permission_classes = [permissions.AllowAny]


class OrderListCreateView(generics.ListCreateAPIView):
    serializer_class = OrderSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        return Order.objects.filter(user=self.request.user)

    def perform_create(self, serializer):
        serializer.save(user=self.request.user)


class OrderDetailView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request, order_id):
        order = get_object_or_404(
            Order.objects.select_related('shipment').prefetch_related('items__product'),
            id=order_id,
            user=request.user,
        )
        return Response(OrderSerializer(order).data)


class ShipmentTrackingView(APIView):
    permission_classes = [permissions.AllowAny]

    def get(self, request, tracking_number):
        shipment = get_object_or_404(
            Shipment.objects.select_related('order'),
            tracking_number__iexact=tracking_number.strip(),
        )
        return Response({
            'tracking_number': shipment.tracking_number,
            'status': shipment.status,
            'estimated_arrival': shipment.estimated_arrival.isoformat() if shipment.estimated_arrival else None,
            'current_location': shipment.current_location,
            'updated_at': shipment.updated_at.isoformat(),
        })


class CartView(APIView):
    permission_classes = [permissions.AllowAny]

    def get(self, request):
        cart = get_cart(request)
        return Response(CartSerializer(cart).data)

    def post(self, request):
        cart = get_cart(request)
        product_id = request.data.get('product_id')
        quantity = int(request.data.get('quantity', 1))
        try:
            product = Product.objects.get(id=product_id)
        except Product.DoesNotExist:
            return Response({'error': 'Product not found'}, status=status.HTTP_404_NOT_FOUND)
        if quantity > product.stock:
            return Response({'error': 'Not enough stock'}, status=status.HTTP_400_BAD_REQUEST)
        item, created = CartItem.objects.get_or_create(cart=cart, product=product)
        if not created:
            item.quantity = min(item.quantity + quantity, product.stock)
        else:
            item.quantity = quantity
        item.save()
        return Response(CartSerializer(cart).data, status=status.HTTP_201_CREATED)

    def patch(self, request, item_id=None):
        try:
            item = CartItem.objects.select_related('product').get(id=item_id, cart=get_cart(request))
        except CartItem.DoesNotExist:
            return Response({'error': 'Item not found'}, status=status.HTTP_404_NOT_FOUND)
        quantity = int(request.data.get('quantity', 1))
        if quantity < 1:
            item.delete()
        else:
            item.quantity = min(quantity, item.product.stock)
            item.save()
        cart = get_cart(request)
        return Response(CartSerializer(cart).data)

    def delete(self, request, item_id=None):
        try:
            item = CartItem.objects.get(id=item_id, cart=get_cart(request))
            item.delete()
            return Response(status=status.HTTP_204_NO_CONTENT)
        except CartItem.DoesNotExist:
            return Response({'error': 'Item not found'}, status=status.HTTP_404_NOT_FOUND)


class CheckoutView(APIView):
    permission_classes = [permissions.IsAuthenticated]
    parser_classes = [JSONParser, MultiPartParser, FormParser]

    def post(self, request):
        from django.db import transaction
        from django.db.models import F

        customer_name = str(request.data.get('customer_name', '')).strip()
        customer_email = str(request.data.get('customer_email', '')).strip()
        customer_phone = str(request.data.get('customer_phone', '')).strip()
        customer_address = str(request.data.get('customer_address', '')).strip()
        payment_method = str(request.data.get('payment_method', '')).strip()
        payment_reference = str(request.data.get('payment_reference', '')).strip()
        payment_currency = str(request.data.get('currency', 'RWF')).strip().upper()
        payment_proof = request.FILES.get('payment_proof')
        if not customer_name or not customer_email or not customer_address:
            return Response({'error': 'Name, email, and delivery address are required.'}, status=status.HTTP_400_BAD_REQUEST)
        if payment_method != 'mobile_money':
            return Response({'error': 'Mobile Money is the available payment method.'}, status=status.HTTP_400_BAD_REQUEST)
        if len(payment_reference) > 128:
            return Response({'error': 'Mobile Money transaction reference is too long.'}, status=status.HTTP_400_BAD_REQUEST)
        if not payment_proof:
            return Response({'error': 'Upload a screenshot of your MTN MoMo payment.'}, status=status.HTTP_400_BAD_REQUEST)
        try:
            serializers.ImageField().run_validation(payment_proof)
        except serializers.ValidationError as exc:
            return Response({'error': str(exc.detail[0])}, status=status.HTTP_400_BAD_REQUEST)

        cart = get_cart(request)
        items = cart.items.select_related('product').all()
        if not items.exists():
            return Response({'error': 'Cart is empty'}, status=status.HTTP_400_BAD_REQUEST)

        # Validate stock & compute totals
        order_total = 0
        for ci in items:
            if ci.product.stock < ci.quantity:
                return Response({'error': f'Not enough stock for {ci.product.name}'}, status=status.HTTP_400_BAD_REQUEST)
            order_total += ci.product.price * ci.quantity

        try:
            payment_amount, exchange_rate = convert_rwf_amount(order_total, payment_currency)
        except ValueError as exc:
            return Response({'error': str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        with transaction.atomic():
            # Create unified order
            order = Order.objects.create(
                user=request.user,
                customer_name=customer_name,
                customer_email=customer_email,
                customer_phone=customer_phone,
                customer_address=customer_address,
                shipping_address={
                    'full_name': customer_name,
                    'phone': customer_phone,
                    'address': customer_address,
                },
                payment_method='mobile_money',
                flutterwave_transaction_id=payment_reference,
                payment_proof=payment_proof,
                total_price=order_total,
                payment_currency=payment_currency,
                payment_amount=payment_amount,
                exchange_rate_to_rwf=exchange_rate,
            )

            for ci in items:
                OrderItem.objects.create(
                    order=order,
                    product=ci.product,
                    quantity=ci.quantity,
                    price=ci.product.price,
                )
                # Stock update
                Product.objects.filter(id=ci.product_id, stock__gte=ci.quantity).update(
                    stock=F('stock') - ci.quantity
                )

            cart.items.all().delete()

        Shipment.objects.get_or_create(order=order)

        return Response(OrderSerializer(order).data, status=status.HTTP_201_CREATED)



# ─────────────────────────────────────────────────────────────
# Django (server-rendered) Checkout Flow


def checkout_view(request):
    return render(request, 'checkout.html')


def process_order(request):
    if request.method != 'POST':
        return redirect('checkout')

    cart = get_cart(request)
    items = cart.items.select_related('product').all()
    if not items.exists():
        return render(request, 'checkout.html', {'cart_items': [], 'order_total': 0, 'error': 'Your cart is empty.'})

    form = CheckoutForm(request.POST)
    if not form.is_valid():
        order_total = sum(i.subtotal for i in items)
        return render(
            request,
            'checkout.html',
            {'cart_items': items, 'order_total': order_total, 'form': form, 'error': None},
        )

    data = form.cleaned_data
    order_total = sum(i.subtotal for i in items)

    order = Order.objects.create(
        user=request.user,
        customer_name=data['customer_name'],
        customer_email=data['customer_email'],
        customer_phone=data.get('customer_phone', '') or '',
        customer_address=data['customer_address'],
        total_price=order_total,
    )

    from django.db import transaction
    from django.db.models import F

    with transaction.atomic():
        for cart_item in items:
            OrderItem.objects.create(
                order=order,
                product=cart_item.product,
                quantity=cart_item.quantity,
                price=cart_item.product.price,
            )
            Product.objects.filter(id=cart_item.product_id, stock__gte=cart_item.quantity).update(
                stock=F('stock') - cart_item.quantity
            )

        cart.items.all().delete()

    Shipment.objects.get_or_create(order=order)

    return redirect(reverse('order_confirmation', kwargs={'order_id': order.id}))


def order_confirmation(request, order_id: int):
    from .jwt_auth import get_user_from_jwt_cookie_or_header
    user = get_user_from_jwt_cookie_or_header(request)
    order = None
    if user is not None and user.is_authenticated:
        order = get_object_or_404(
            Order.objects.select_related('shipment'),
            id=order_id,
            user=user,
        )

    items = order.items.select_related('product').all() if order else []
    return render(
        request,
        'order_confirmation.html',
        {
            'order': order,
            'order_items': items,
            'shipment': getattr(order, 'shipment', None) if order else None,
            'order_id': order_id,
        },
    )


class AuthMeView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        return Response({
            'id': request.user.id,
            'username': request.user.username,
            'email': request.user.email,
            'is_staff': request.user.is_staff,
            'is_superuser': request.user.is_superuser,
        })


@login_required
def login_redirect(request):
    """Role-based redirect after successful Django login."""
    from .dashboard_access import get_role
    role = get_role(request.user)
    if role == 'admin':
        return redirect('admin_dashboard')
    return redirect('customer_dashboard')
