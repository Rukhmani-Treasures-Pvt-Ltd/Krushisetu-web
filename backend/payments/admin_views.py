"""Staff API for payments (registered in adminpanel/urls.py under /api/admin/).

GET  payments/?status=&kind=&test=&q=   every payment, newest first (paged)
GET  payments/summary/?days=30          money in, refunds, failed and waiting checkouts
GET  payments/<id>/                     one payment with its credit entries
POST payments/<id>/check/               ask the gateway again (a payment still waiting)
POST payments/<id>/refund/  {note}      Super Admin only: give the money back
"""
from datetime import timedelta

from django.conf import settings
from django.db.models import Count, Q, Sum
from django.db.models.functions import Coalesce
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.serializers import TrimmedChar
from accounts.views import IsStaffMember, error
from adminpanel.models import Activity, log
from adminpanel.views import IsSuperAdmin, paged

from . import flow
from . import gateway as gateways
from .models import ABANDONED_AFTER, Payment
from .views import PaymentSerializer

STATUSES = {'created', 'abandoned', 'paid', 'failed', 'refunded'}


class AdminPaymentSerializer(PaymentSerializer):
    user = serializers.SerializerMethodField()
    gateway = serializers.CharField()
    confirmedBy = serializers.CharField(source='confirmed_by')
    refundId = serializers.CharField(source='refund_id')
    refundedBy = serializers.CharField(source='refunded_by_name')

    class Meta(PaymentSerializer.Meta):
        fields = PaymentSerializer.Meta.fields + ['user', 'gateway', 'confirmedBy', 'refundId', 'refundedBy']

    def get_user(self, payment):
        user = payment.user
        if user is None:
            return {'id': None, 'name': payment.user_name or 'Deleted account', 'phone': payment.user_phone, 'role': None}
        return {'id': user.pk, 'name': user.name, 'phone': user.phone, 'role': user.role}


def payments():
    return Payment.objects.select_related('user')


class PaymentListView(APIView):
    permission_classes = [IsStaffMember]

    def get(self, request):
        rows = payments()
        params = request.query_params
        wanted = params.get('status')
        if wanted == 'abandoned':
            rows = rows.filter(status=Payment.Status.CREATED, created_at__lt=timezone.now() - ABANDONED_AFTER)
        elif wanted == 'created':
            rows = rows.filter(status=Payment.Status.CREATED, created_at__gte=timezone.now() - ABANDONED_AFTER)
        elif wanted in STATUSES:
            rows = rows.filter(status=wanted)
        if params.get('kind') in Payment.Kind.values:
            rows = rows.filter(kind=params['kind'])
        if params.get('test') in ('0', '1'):
            rows = rows.filter(test=params['test'] == '1')
        if params.get('user', '').isdigit():
            rows = rows.filter(user_id=params['user'])
        text = params.get('q', '').strip()[:60]
        if text:
            rows = rows.filter(
                Q(order_id__icontains=text) | Q(payment_id__icontains=text) | Q(user_name__icontains=text) | Q(user_phone__icontains=text)
                | Q(listing_title__icontains=text)
            )
        return paged(self, request, rows, AdminPaymentSerializer)


class PaymentSummaryView(APIView):
    permission_classes = [IsStaffMember]

    def get(self, request):
        days = int(request.query_params['days']) if request.query_params.get('days', '').isdigit() else 30
        since = timezone.now() - timedelta(days=max(1, min(days, 365)))
        money = Q(status__in=[Payment.Status.PAID, Payment.Status.REFUNDED])
        row = Payment.objects.filter(created_at__gte=since).aggregate(
            received=Coalesce(Sum('amount', filter=money & Q(test=False)), 0),
            refunded=Coalesce(Sum('amount', filter=Q(status=Payment.Status.REFUNDED, test=False)), 0),
            testValue=Coalesce(Sum('amount', filter=money & Q(test=True)), 0),
            paid=Count('pk', filter=money),
            packs=Coalesce(Sum('amount', filter=money & Q(test=False, kind=Payment.Kind.PACK)), 0),
            boosts=Coalesce(Sum('amount', filter=money & Q(test=False, kind=Payment.Kind.BOOST)), 0),
            failed=Count('pk', filter=Q(status=Payment.Status.FAILED)),
            abandoned=Count('pk', filter=Q(status=Payment.Status.CREATED, created_at__lt=timezone.now() - ABANDONED_AFTER)),
            refunds=Count('pk', filter=Q(status=Payment.Status.REFUNDED)),
        )
        gateway = gateways.get()
        return Response({
            'days': days, **row, 'net': row['received'] - row['refunded'],
            'gateway': gateway.name, 'testMode': gateway.test, 'available': gateway.available,
            'webhook': bool(settings.RAZORPAY_WEBHOOK_SECRET) if gateway.name == 'razorpay' else None,
        })


class PaymentDetailView(APIView):
    permission_classes = [IsStaffMember]

    def get(self, request, pk):
        payment = get_object_or_404(payments(), pk=pk)
        entries = [
            {'id': e.pk, 'reason': e.reason, 'change': e.change, 'balance': e.balance_after, 'note': e.note, 'createdAt': e.created_at}
            for e in payment.credit_entries.order_by('created_at', 'id')
        ]
        return Response({**AdminPaymentSerializer(payment).data, 'creditEntries': entries})


class PaymentCheckView(APIView):
    permission_classes = [IsStaffMember]

    def post(self, request, pk):
        payment = get_object_or_404(payments(), pk=pk)
        try:
            payment = flow.check(payment)
        except flow.PaymentProblem as problem:
            return error(problem.code, problem.message, problem.status)
        return Response(AdminPaymentSerializer(payments().get(pk=payment.pk)).data)


class RefundSerializer(serializers.Serializer):
    note = TrimmedChar(min_length=3, max_length=200)


class PaymentRefundView(APIView):
    """POST {note}: refunds the whole amount and takes back what is left (pack credits, boost hours)."""

    permission_classes = [IsSuperAdmin]

    def post(self, request, pk):
        payment = get_object_or_404(payments(), pk=pk)
        form = RefundSerializer(data=request.data)
        form.is_valid(raise_exception=True)
        try:
            payment = flow.refund(payment, request.user, form.validated_data['note'])
        except flow.PaymentProblem as problem:
            return error(problem.code, problem.message, problem.status)
        taken = payment.refund_result
        back = f", took back {taken['credits']} credits" if 'credits' in taken else (f", took back {taken['hours']} boost hours" if 'hours' in taken else '')
        log(request.user, Activity.Action.PAYMENT_REFUNDED, payment,
            f'Refunded ₹{payment.amount} ({payment.get_kind_display().lower()} {payment.item}) to {payment.user_name}{back}: {payment.refund_note}')
        return Response(AdminPaymentSerializer(payments().get(pk=payment.pk)).data)
