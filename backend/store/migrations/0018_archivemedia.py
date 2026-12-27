# Generated for the public media archive and homepage slideshow.
import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('store', '0017_productimage'),
    ]

    operations = [
        migrations.CreateModel(
            name='ArchiveMedia',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('title', models.CharField(max_length=160)),
                ('caption', models.TextField(blank=True, default='')),
                ('image', models.ImageField(blank=True, null=True, upload_to='archives/images/')),
                ('video', models.FileField(blank=True, null=True, upload_to='archives/videos/')),
                ('is_featured', models.BooleanField(default=False, help_text='Show this item in the homepage slideshow')),
                ('is_active', models.BooleanField(default=True, help_text='Visible on the public Archives page')),
                ('created_at', models.DateTimeField(auto_now_add=True)),
            ],
            options={
                'verbose_name': 'archive item',
                'verbose_name_plural': 'archive items',
                'ordering': ['-created_at'],
            },
        ),
    ]
