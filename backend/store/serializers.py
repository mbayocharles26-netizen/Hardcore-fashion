from rest_framework import serializers
from django.contrib.auth.models import User
from .models import Category, Product, Order, OrderItem, Cart, CartItem, Shipment


class UserSerializer(serializers.ModelSerializer):
    customer_id = serializers.IntegerField(source='id', read_only=True)
    password = serializers.CharField(write_only=True, min_length=8, max_length=128)

    class Meta:
        model = User
        fields = ['id', 'customer_id', 'username', 'email', 'password']

    def create(self, validated_data):
        return User.objects.create_user(**validated_data)


class CategorySerializer(serializers.ModelSerializer):
    class Meta:
        model = Category
        fields = ['id', 'name', 'slug']


class ProductSerializer(serializers.ModelSerializer):
    category_name = serializers.CharField(source='category.name', read_only=True)
    images = serializers.SerializerMethodField()

    def get_images(self, obj):
        request = self.context.get('request')
        image_urls = []
        if obj.image:
            url = obj.image.url
            image_urls.append(request.build_absolute_uri(url) if request else url)
        for gallery_image in obj.gallery_images.all():
            url = gallery_image.image.url
            image_urls.append(request.build_absolute_uri(url) if request else url)
        return image_urls

    class Meta:
        model = Product
        fields = [
            'id', 'name', 'slug', 'description', 'price', 'stock', 'image',
            'category', 'category_name', 'images', 'created_at'
        ]
        extra_kwargs = {
            'name':        {'max_length': 200},
            'slug':        {'max_length': 200},
            'description': {'max_length': 5000},
            'price':       {'max_digits': 10, 'decimal_places': 2, 'min_value': 0},
            'stock':       {'min_value': 0},
        }


class OrderItemSerializer(serializers.ModelSerializer):
    product_name = serializers.CharField(source='product.name', read_only=True)

    class Meta:
        model = OrderItem
        fields = ['id', 'product', 'product_name', 'quantity', 'price']


class ShipmentTrackingSerializer(serializers.ModelSerializer):
    class Meta:
        model = Shipment
        fields = ['tracking_number', 'status', 'estimated_arrival', 'current_location', 'updated_at']


class OrderSerializer(serializers.ModelSerializer):
    items = OrderItemSerializer(many=True, read_only=True)
    shipment = ShipmentTrackingSerializer(read_only=True)

    class Meta:
        model = Order
        fields = [
            'id', 'status', 'total_price', 'payment_currency', 'payment_amount',
            'exchange_rate_to_rwf', 'items', 'shipment', 'order_date',
        ]



class CartItemSerializer(serializers.ModelSerializer):
    product_name = serializers.CharField(source='product.name', read_only=True)
    product_price = serializers.DecimalField(source='product.price', max_digits=10, decimal_places=2, read_only=True)
    subtotal = serializers.DecimalField(max_digits=10, decimal_places=2, read_only=True)
    shipping_days = serializers.IntegerField(source='product.shipping_days', read_only=True)

    class Meta:
        model = CartItem
        fields = ['id', 'product', 'product_name', 'product_price', 'quantity', 'subtotal', 'shipping_days']


class CartSerializer(serializers.ModelSerializer):
    items = CartItemSerializer(many=True, read_only=True)

    class Meta:
        model = Cart
        fields = ['id', 'items', 'created_at']
