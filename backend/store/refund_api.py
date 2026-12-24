"""
Refund Management API
- Customer: request refund, list own refunds
- Admin:    override status, mark processed, reports
"""
from rest_framework import permissions, serializers, status
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import Order, Refund
from .admin_api import IsPlatformAdmin



# ── Serializer ─────────────────────────────────────────────────────────────────

class RefundSerializer(serializers.ModelSerializer):
    order_id       = serializers.IntegerField(source='order.id', read_only=True)
    customer_name  = serializers.SerializerMethodField()

    class Meta:
        model  = Refund
        fields = [
            'id', 'order_id', 'customer_name',
            'status', 'reason', 'notes', 'admin_note',
            'created_at', 'updated_at',
        ]

    def get_customer_name(self, obj):
        return obj.customer.get_full_name() or obj.customer.username if obj.customer else ''


# ── Customer: create request ───────────────────────────────────────────────────

class RefundRequestView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        order_id = request.data.get('order_id')
        reason   = (request.data.get('reason') or '').strip()
        notes    = (request.data.get('notes') or '').strip()

        if not order_id or not reason:
            return Response({'detail': 'order_id and reason are required.'}, status=status.HTTP_400_BAD_REQUEST)

        order = Order.objects.filter(id=order_id, user=request.user, status__in=['delivered', 'cancelled']).first()
        if not order:
            return Response({'detail': 'Order not eligible for refund.'}, status=status.HTTP_404_NOT_FOUND)

        if Refund.objects.filter(order=order, customer=request.user).exists():
            return Response({'detail': 'Refund already requested for this order.'}, status=status.HTTP_400_BAD_REQUEST)

        refund = Refund.objects.create(
            order=order, customer=request.user, reason=reason, notes=notes,
        )

        return Response(RefundSerializer(refund).data, status=status.HTTP_201_CREATED)



# ── Admin: override + mark processed ──────────────────────────────────────────

class RefundAdminActionView(APIView):
    permission_classes = [IsPlatformAdmin]

    def patch(self, request, refund_id):
        refund = Refund.objects.filter(id=refund_id).first()
        if not refund:
            return Response({'detail': 'Not found.'}, status=status.HTTP_404_NOT_FOUND)

        new_status = request.data.get('status')
        valid = {s[0] for s in Refund.STATUS_CHOICES}
        if new_status not in valid:
            return Response({'detail': f'status must be one of {valid}.'}, status=status.HTTP_400_BAD_REQUEST)

        refund.status     = new_status
        refund.admin_note = request.data.get('admin_note', refund.admin_note)
        refund.save(update_fields=['status', 'admin_note', 'updated_at'])
        return Response(RefundSerializer(refund).data)


# ── List (role-aware) ──────────────────────────────────────────────────────────

class RefundListView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        user = request.user

        if getattr(user, 'admin_profile', None) and user.admin_profile.is_active:
            qs = Refund.objects.select_related('order', 'customer').all()
        else:
            qs = Refund.objects.filter(customer=user).select_related('order', 'customer')

        status_filter = request.query_params.get('status')
        if status_filter:
            qs = qs.filter(status=status_filter)

        serializer = RefundSerializer(qs, many=True)
        return Response(serializer.data)


# ── Admin reports ──────────────────────────────────────────────────────────────

class RefundReportsView(APIView):
    permission_classes = [IsPlatformAdmin]

    def get(self, request):
        qs = Refund.objects.all()
        total = qs.count()
        by_status = {s: qs.filter(status=s).count() for s, _ in Refund.STATUS_CHOICES}
        total_orders = Order.objects.count()
        refund_rate  = round((total / total_orders * 100), 2) if total_orders else 0

        return Response({
            'total_refunds': total,
            'refund_rate':   refund_rate,
            'by_status':     by_status,
        })
