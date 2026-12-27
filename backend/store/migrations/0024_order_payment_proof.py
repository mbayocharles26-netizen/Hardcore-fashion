from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('store', '0023_order_mtn_mobile_money_label'),
    ]

    operations = [
        migrations.AddField(
            model_name='order',
            name='payment_proof',
            field=models.ImageField(blank=True, null=True, upload_to='payment_proofs/'),
        ),
    ]
