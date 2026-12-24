from django.conf import settings
from django.core.mail import EmailMultiAlternatives, send_mail
from django.template.loader import render_to_string
from django.utils import timezone


def send_otp_email(*, to_email: str, otp_code: str, subject: str = 'Your OTP Code') -> None:
    if settings.EMAIL_BACKEND == 'django.core.mail.backends.console.EmailBackend':
        raise RuntimeError('OTP email is configured for terminal output. Set EMAIL_BACKEND to the SMTP backend.')
    if not settings.EMAIL_HOST_USER or not settings.EMAIL_HOST_PASSWORD:
        raise RuntimeError('SMTP is not configured. Set EMAIL_HOST_USER and EMAIL_HOST_PASSWORD in the environment.')
    if not settings.DEFAULT_FROM_EMAIL:
        raise RuntimeError('Set EMAIL_FROM_ADDRESS to the authenticated sender email.')

    message = f'Your one-time password is: {otp_code}\n\nPlease do not share this code with anyone.'
    send_mail(
        subject,
        message,
        settings.DEFAULT_FROM_EMAIL,
        [to_email],
        fail_silently=False,
    )


def send_tracking_email(*, to_email: str, customer_name: str, order_id: int,
                        tracking_number: str, track_url: str) -> None:
    if not settings.DEFAULT_FROM_EMAIL:
        return
    subject = f'Your Hardcore Fashion Order #{order_id} Has Shipped!'
    message = (
        f'Hi {customer_name},\n\n'
        f'Great news — your order #{order_id} is on its way!\n\n'
        f'Tracking Code: {tracking_number}\n'
        f'Track your shipment here: {track_url}\n\n'
        f'Thank you for shopping with Hardcore Fashion Store.'
    )
    send_mail(subject, message, settings.DEFAULT_FROM_EMAIL, [to_email], fail_silently=True)


def send_payment_receipt_email(order, admin_email: str) -> None:
    """Email the branded payment receipt after an admin confirms an order."""
    if not settings.DEFAULT_FROM_EMAIL or not order.customer_email:
        return
    items = list(order.items.select_related('product').all())
    context = {
        'order': order,
        'items': items,
        'admin_email': order.payment_confirmed_by_email or admin_email or settings.DEFAULT_FROM_EMAIL,
        'confirmed_at': order.payment_confirmed_at or timezone.now(),
        'payment_label': order.get_payment_method_display() or 'Payment',
    }
    subject = f'Payment receipt for Hardcore Fashion Order #{order.id}'
    text = render_to_string('emails/payment_receipt.txt', context)
    html = render_to_string('emails/payment_receipt.html', context)
    message = EmailMultiAlternatives(
        subject, text, settings.DEFAULT_FROM_EMAIL, [order.customer_email]
    )
    message.attach_alternative(html, 'text/html')
    message.send(fail_silently=True)
