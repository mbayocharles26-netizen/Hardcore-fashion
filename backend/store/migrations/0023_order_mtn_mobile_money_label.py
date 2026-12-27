from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('store', '0022_archivemediaasset'),
    ]

    operations = [
        migrations.AlterField(
            model_name='order',
            name='payment_method',
            field=models.CharField(
                blank=True,
                choices=[
                    ('flutterwave', 'Flutterwave'),
                    ('paypal', 'PayPal'),
                    ('mobile_money', 'MTN Mobile Money'),
                    ('stripe', 'Stripe'),
                    ('cod', 'Cash on Delivery'),
                ],
                default='',
                max_length=20,
            ),
        ),
    ]
