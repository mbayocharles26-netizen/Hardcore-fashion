from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('store', '0020_currency_rates_and_order_currency'),
    ]

    operations = [
        migrations.AddField(
            model_name='archivemedia',
            name='is_muted',
            field=models.BooleanField(default=True, help_text='Mute archive videos during playback'),
        ),
    ]
