from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('store', '0018_archivemedia'),
    ]

    operations = [
        migrations.AddField(
            model_name='order',
            name='payment_confirmed_at',
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name='order',
            name='payment_confirmed_by_email',
            field=models.EmailField(blank=True, default='', max_length=254),
        ),
    ]
