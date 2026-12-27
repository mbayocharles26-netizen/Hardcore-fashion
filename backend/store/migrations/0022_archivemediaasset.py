import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('store', '0021_archivemedia_is_muted'),
    ]

    operations = [
        migrations.CreateModel(
            name='ArchiveMediaAsset',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('image', models.ImageField(blank=True, null=True, upload_to='archives/images/')),
                ('video', models.FileField(blank=True, null=True, upload_to='archives/videos/')),
                ('sort_order', models.PositiveSmallIntegerField(default=1)),
                ('archive', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='assets', to='store.archivemedia')),
            ],
            options={
                'ordering': ['sort_order', 'id'],
            },
        ),
    ]
