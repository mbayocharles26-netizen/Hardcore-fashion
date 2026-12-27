import hmac
import json
import requests

from django.conf import settings


def flutterwave_headers():
    return {
        'Authorization': f'Bearer {settings.FLUTTERWAVE_SECRET_KEY}',
        'Content-Type': 'application/json',
    }


def flutterwave_base_url():
    return 'https://api.flutterwave.com'  # works for both test/live endpoints per Flutterwave docs


def flutterwave_pay_endpoint():
    # Charge/Payment initialization endpoint
    return f'{flutterwave_base_url()}/v3/payments'


def create_payment(reference: str, tx_ref: str, amount: str, currency: str, customer: dict, redirect_url: str):
    payload = {
        'tx_ref': reference,
        'amount': amount,
        'currency': currency,
        'redirect_url': redirect_url,
        'payment_options': 'card,ussd' if currency == 'RWF' else 'card',
        'customer': customer,
        'customizations': {
            'title': 'Hardcore Fashion Store',
            'description': 'Payment for your order',
        },
    }

    resp = requests.post(
        flutterwave_pay_endpoint(),
        headers=flutterwave_headers(),
        data=json.dumps(payload),
        timeout=30,
    )
    resp.raise_for_status()
    return resp.json()


def verify_transaction(transaction_id: str):
    resp = requests.get(
        f'{flutterwave_base_url()}/v3/transactions/{transaction_id}/verify',
        headers=flutterwave_headers(),
        timeout=30,
    )
    resp.raise_for_status()
    return resp.json()


def verify_webhook_signature(raw_body: bytes, received_signature: str) -> bool:
    secret = str(getattr(settings, 'FLUTTERWAVE_WEBHOOK_SECRET', '') or '')
    if not secret or not received_signature:
        return False
    return hmac.compare_digest(secret, str(received_signature))

