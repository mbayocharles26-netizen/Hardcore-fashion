import os
from decimal import Decimal, ROUND_HALF_UP

from django.urls import path
from django.shortcuts import render, get_object_or_404
from django.http import FileResponse, HttpResponse
from django.utils import timezone
from django.core import signing

from django.db.models import Q
from .models import Product, Category, ArchiveMedia, Order, AdminProfile
from .views import checkout_view, process_order, order_confirmation, login_redirect


def index(request):
    featured = (
        Product.objects.filter(is_active=True, is_featured=True)
        .select_related('category')[:8]
    )
    categories = Category.objects.all()
    return render(request, 'index.html', {
        'featured': featured,
        'categories': categories,
        'slideshow_items': ArchiveMedia.objects.filter(is_active=True, is_featured=True),
    })


def archives(request):
    items = ArchiveMedia.objects.filter(is_active=True).prefetch_related('assets')
    return render(request, 'archives.html', {'archive_items': items})


def receipt_view(request, order_id):
    user = _jwt_user(request)
    if not user:
        return render(request, '403.html', status=403)
    order = get_object_or_404(
        Order.objects.prefetch_related('items__product'),
        pk=order_id,
        user=user,
        status__in=['processing', 'shipped', 'delivered'],
    )
    from django.conf import settings
    signer = AdminProfile.objects.filter(is_active=True).select_related('user').exclude(user__email='').first()
    admin_email = order.payment_confirmed_by_email or (signer.user.email if signer else settings.DEFAULT_FROM_EMAIL)
    rate_to_rwf = Decimal(str(order.exchange_rate_to_rwf or 1))
    payment_currency = order.payment_currency or 'RWF'
    quantum = Decimal('1') if payment_currency == 'RWF' else Decimal('0.01')

    def paid_amount(value):
        return (Decimal(str(value or 0)) / rate_to_rwf).quantize(quantum, rounding=ROUND_HALF_UP)

    items = list(order.items.select_related('product').all())
    payment_items = [
        {'product': item.product, 'quantity': item.quantity,
         'unit_amount': paid_amount(item.price), 'line_total': paid_amount(item.line_total)}
        for item in items
    ]
    return render(request, 'receipt.html', {
        'order': order,
        'items': payment_items,
        'payment_currency': payment_currency,
        'paid_subtotal': paid_amount(order.subtotal),
        'paid_shipping': paid_amount(order.shipping_cost),
        'paid_tax': paid_amount(order.tax_amount),
        'paid_total': order.payment_amount if order.payment_amount is not None else paid_amount(order.total_price),
        'confirmed_at': order.payment_confirmed_at or order.order_date or timezone.now(),
        'payment_label': order.get_payment_method_display() or 'Payment',
        'admin_email': admin_email,
    })


def receipt_verify(request, order_id, token):
    try:
        receipt = signing.loads(token, salt='payment-invoice-verification-v1')
    except signing.BadSignature:
        return render(request, 'receipt_verify.html', {'valid': False}, status=404)
    if receipt.get('order_id') != order_id:
        return render(request, 'receipt_verify.html', {'valid': False}, status=404)
    return render(request, 'receipt_verify.html', {
        'valid': True,
        'receipt': receipt,
        'payment_status': 'Paid' if receipt.get('paid') else 'Awaiting payment verification',
    })


def products(request):
    qs = Product.objects.select_related('category').filter(is_active=True)
    categories = Category.objects.all()

    search = request.GET.get('search', '').strip()
    category_slug = request.GET.get('category', '').strip()
    sort = request.GET.get('sort', '')

    if search:
        # Split into individual words so "blue shirt" matches both terms
        terms = [t for t in search.split() if t]
        for term in terms:
            qs = qs.filter(
                Q(name__icontains=term) |
                Q(description__icontains=term) |
                Q(category__name__icontains=term) |
                Q(attributes__icontains=term)
            )
    if category_slug:
        qs = qs.filter(category__slug=category_slug)
    if sort == 'price_asc':
        qs = qs.order_by('price')
    elif sort == 'price_desc':
        qs = qs.order_by('-price')
    elif sort == 'name':
        qs = qs.order_by('name')

    return render(request, 'products.html', {
        'products': qs,
        'categories': categories,
        'search': search,
        'active_category': category_slug,
        'sort': sort,
        'total_count': qs.count(),
    })


def product_detail(request, slug):
    product = get_object_or_404(
        Product.objects.select_related('category').filter(is_active=True),
        slug=slug,
    )
    related = (
        Product.objects.filter(
            category=product.category,
            is_active=True,
        )
        .exclude(id=product.id)
        .order_by('?')[:3]
    )
    return render(request, 'product_detail.html', {
        'product': product,
        'related': related,
    })


def cart(request):
    return render(request, 'cart.html')


def checkout(request):
    return checkout_view(request)


def login_view(request):
    return render(request, 'login.html')


def register_view(request):
    return render(request, 'register.html')


def forgot_password_view(request):
    return render(request, 'forgot_password.html')


from .dashboard_access import get_role
from .jwt_auth import get_user_from_jwt_cookie_or_header


def _jwt_user(request):
    """Resolve user from JWT Bearer token (Authorization header or cookie)."""
    return get_user_from_jwt_cookie_or_header(request)


def admin_dashboard_view(request):
    user = _jwt_user(request)
    if not user or get_role(user) != 'admin':
        return render(request, '403.html', status=403)
    return render(request, 'admin_panel.html')


def admin_panel_view(request):
    # Backwards-compatible alias — same JWT-aware guard
    user = _jwt_user(request)
    if not user or get_role(user) != 'admin':
        return render(request, '403.html', status=403)
    return render(request, 'admin_panel.html')


def customer_dashboard_view(request):
    return render(request, 'customer_dashboard.html')


def reports_view(request):
    return render(request, 'reports.html')


def track_shipment_view(request):
    return render(request, 'track_shipment.html')


def contact_view(request):
    return render(request, 'contact.html')


def _frontend_static(*parts):
    """Resolve a path inside frontend/static regardless of rootDir."""
    # Try next to manage.py first (works locally and on Render)
    backend_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    candidate = os.path.join(backend_dir, '..', 'frontend', 'static', *parts)
    candidate = os.path.normpath(candidate)
    if os.path.exists(candidate):
        return candidate
    # Fallback: collectstatic output inside backend/staticfiles
    return os.path.normpath(os.path.join(backend_dir, 'staticfiles', *parts))


def service_worker(request):
    sw_path = _frontend_static('service-worker.js')
    with open(sw_path, 'rb') as f:
        response = HttpResponse(f.read(), content_type='application/javascript')
    response['Service-Worker-Allowed'] = '/'
    response['Cache-Control'] = 'no-cache'
    return response


def favicon(request):
    icon_path = _frontend_static('images', 'icon-192.png')
    return FileResponse(open(icon_path, 'rb'), content_type='image/png')


def offline(request):
    return render(request, 'offline.html')


urlpatterns = [
    path('', index, name='index'),
    path('archives/', archives, name='archives'),
    path('receipt/<int:order_id>/', receipt_view, name='payment_receipt'),
    path('receipt/verify/<int:order_id>/<str:token>/', receipt_verify, name='verify_payment_receipt'),
    path('products/', products, name='products'),
    path('products/<slug:slug>/', product_detail, name='product_detail'),
    path('cart/', cart, name='cart'),
    path('checkout/', checkout, name='checkout'),
    path('order/confirmation/<int:order_id>/', order_confirmation, name='order_confirmation'),
    path('login/', login_view, name='login'),
    path('register/', register_view, name='register'),
    path('forgot-password/', forgot_password_view, name='forgot_password'),

    # Role-based dashboards
    path('admin/dashboard/', admin_dashboard_view, name='admin_dashboard'),
    path('admin-panel/', admin_panel_view, name='admin_panel'),

    path('customer-dashboard/', customer_dashboard_view, name='customer_dashboard'),

    path('redirect/', login_redirect, name='login_redirect'),

    path('dashboard/', lambda request: render(request, 'dashboard.html'), name='dashboard'),
    path('customer/', customer_dashboard_view, name='customer_dashboard_legacy'),

    path('reports/', reports_view, name='reports'),
    path('track-shipment/', track_shipment_view, name='track_shipment'),
    path('sw.js', service_worker, name='service_worker'),
    path('favicon.ico', favicon, name='favicon'),
    path('offline/', offline, name='offline'),
    path('contact/', contact_view, name='contact'),
]

