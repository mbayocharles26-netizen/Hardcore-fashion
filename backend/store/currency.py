from decimal import Decimal, ROUND_HALF_UP

from .models import CurrencyRate


CURRENCIES = ('RWF', 'USD', 'LRD')


def convert_rwf_amount(amount, currency, rates=None):
    """Convert an RWF catalog/order amount and return (amount, RWF per unit)."""
    currency = str(currency or 'RWF').upper()
    if currency not in CURRENCIES:
        raise ValueError('Currency must be RWF, USD, or LRD.')

    rates = rates or CurrencyRate.current()
    amount = Decimal(str(amount))
    if currency == 'USD':
        rate_to_rwf = Decimal(rates.usd_to_rwf)
        digits = Decimal('0.01')
    elif currency == 'LRD':
        rate_to_rwf = Decimal(rates.usd_to_rwf) / Decimal(rates.usd_to_lrd)
        digits = Decimal('0.01')
    else:
        rate_to_rwf = Decimal('1')
        digits = Decimal('1')

    converted = (amount / rate_to_rwf).quantize(digits, rounding=ROUND_HALF_UP)
    return converted, rate_to_rwf
