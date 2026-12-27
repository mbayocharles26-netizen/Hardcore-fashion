from django.core.management.base import BaseCommand
from django.contrib.auth.models import User
from store.models import AdminProfile


class Command(BaseCommand):
    help = 'Update admin and customer credentials'

    def handle(self, *args, **options):
        # ── Update admin (id=9) ──
        try:
            admin = User.objects.get(id=9)
            admin.username = 'mbayocharles26'
            admin.email = 'mbayocharles26@gmail.com'
            admin.set_password('XYZFRANK@#231')
            admin.save()
            self.stdout.write(self.style.SUCCESS(f'Admin updated: username="{admin.username}" email="{admin.email}"'))
        except User.DoesNotExist:
            self.stdout.write(self.style.ERROR('Admin user (id=9) not found.'))

        # ── Update customer (id=11) ──
        try:
            customer = User.objects.get(id=11)
            customer.set_password('XYZFRANK@#231')
            customer.save()
            self.stdout.write(self.style.SUCCESS(f'Customer updated: username="{customer.username}" email="{customer.email}"'))
        except User.DoesNotExist:
            self.stdout.write(self.style.ERROR('Customer user (id=11) not found.'))

