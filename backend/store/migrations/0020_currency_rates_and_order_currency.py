from decimal import Decimal

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('store', '0019_order_payment_confirmation_receipt'),
    ]

    operations = [
        migrations.CreateModel(
            name='CurrencyRate',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('usd_to_lrd', models.DecimalField(decimal_places=4, default=Decimal('160.99'), max_digits=12)),
                ('usd_to_rwf', models.DecimalField(decimal_places=4, default=Decimal('1478.63'), max_digits=12)),
                ('updated_at', models.DateTimeField(auto_now=True)),
            ],
            options={
                'verbose_name': 'Currency rate',
                'verbose_name_plural': 'Currency rates',
            },
        ),
        migrations.AddField(
            model_name='order',
            name='exchange_rate_to_rwf',
            field=models.DecimalField(decimal_places=8, default=Decimal('1'), max_digits=16),
        ),
        migrations.AddField(
            model_name='order',
            name='payment_amount',
            field=models.DecimalField(blank=True, decimal_places=2, max_digits=12, null=True),
        ),
        migrations.AddField(
            model_name='order',
            name='payment_currency',
            field=models.CharField(default='RWF', max_length=3),
        ),
    ]
