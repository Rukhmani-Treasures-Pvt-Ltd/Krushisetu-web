"""Payments API for buyers and farmers (/api/payments/) and the Razorpay webhook.

GET  config/                     prices, gateway, test mode (anyone)
POST orders/                     {kind: pack|boost, item, listingId?} -> a checkout to open
POST verify/                     {orderId, paymentId, signature} from the checkout -> credits or boost
POST orders/<order_id>/cancel/   {reason} the checkout was closed or the payment failed
GET  orders/<order_id>/          one of my payments (asks the gateway if it is still waiting)
GET  mine/                       my payments, newest first
POST simulator/pay/              {orderId, outcome: success|failure} test payments only
POST webhook/                    Razorpay's webhook (signed with RAZORPAY_WEBHOOK_SECRET)
"""
import json
import logging
from datetime import timedelta

from django.conf import settings
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers, status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from accounts.models import User
from accounts.views import error
from listings.models import Listing

from . import flow
from . import gateway as gateways
from .models import Payment

log = logging.getLogger(__name__)
CHECK_AFTER = timedelta(seconds=20)  # a waiting payment is checked with the gateway after this


class IsAppUser(IsAuthenticated):
    def has_permission(self, request, view):
        return super().has_permission(request, view) and request.user.role in (User.Role.FARMER, User.Role.BUYER)


class PaymentSerializer(serializers.ModelSerializer):
    status = serializers.CharField(source='shown_status')
    listingId = serializers.IntegerField(source='listing_id')
    listingTitle = serializers.CharField(source='listing_title')
    orderId = serializers.CharField(source='order_id')
    paymentId = serializers.CharField(source='payment_id')
    failureReason = serializers.CharField(source='failure_reason')
    refundNote = serializers.CharField(source='refund_note')
    refundResult = serializers.JSONField(source='refund_result')
    createdAt = serializers.DateTimeField(source='created_at')
    paidAt = serializers.DateTimeField(source='paid_at')
    refundedAt = serializers.DateTimeField(source='refunded_at')

    class Meta:
        model = Payment
        fields = [
            'id', 'kind', 'item', 'listingId', 'listingTitle', 'amount', 'test', 'status', 'orderId', 'paymentId', 'failureReason',
            'result', 'refundNote', 'refundResult', 'createdAt', 'paidAt', 'refundedAt',
        ]


def problem_response(problem):
    return error(problem.code, problem.message, problem.status)


def boost_plans():
    return [{'id': plan, 'hours': hours, 'price': settings.BOOST_PRICES.get(plan)} for plan, hours in settings.BOOST_PLANS.items()]


class ConfigView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        gateway = gateways.get()
        return Response({
            'gateway': gateway.name, 'testMode': gateway.test, 'available': gateway.available, **gateway.checkout(),
            'packs': [{'id': pack_id, **pack} for pack_id, pack in settings.CONTACT_PACKS.items()],
            'boostPlans': boost_plans(),
        })


class OrderSerializer(serializers.Serializer):
    kind = serializers.ChoiceField(choices=Payment.Kind.choices)
    item = serializers.CharField(max_length=20)
    listingId = serializers.IntegerField(required=False, allow_null=True)


class OrderView(APIView):
    """POST: starts a checkout. The price comes from the server's settings, never from the request."""

    permission_classes = [IsAppUser]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'payment_order'

    def post(self, request):
        form = OrderSerializer(data=request.data)
        form.is_valid(raise_exception=True)
        data = form.validated_data
        listing = None
        if data['kind'] == Payment.Kind.BOOST:
            listing = Listing.objects.filter(pk=data.get('listingId') or 0, owner=request.user).exclude(status=Listing.Status.DELETED).first()
        try:
            payment = flow.start(request.user, data['kind'], data['item'], listing)
        except flow.PaymentProblem as problem:
            return problem_response(problem)
        user = request.user
        return Response({
            'payment': PaymentSerializer(payment).data,
            'checkout': {
                **gateways.get(payment.gateway).checkout(), 'gateway': payment.gateway, 'test': payment.test,
                'orderId': payment.order_id, 'amount': payment.amount_paise, 'currency': 'INR',
                'name': 'KrushiSetu', 'description': flow.describe(payment),
                'prefill': {'name': user.name, 'contact': user.phone},
            },
        }, status=status.HTTP_201_CREATED)


def my_payment(request, order_id):
    return get_object_or_404(Payment, order_id=order_id, user=request.user)


def outcome(payment, request):
    """The reply after a payment step: the payment and the buyer's balance."""
    request.user.refresh_from_db(fields=['contact_credits'])
    return Response({'payment': PaymentSerializer(payment).data, 'credits': request.user.contact_credits})


class VerifySerializer(serializers.Serializer):
    orderId = serializers.CharField(max_length=40)
    paymentId = serializers.CharField(max_length=40)
    signature = serializers.CharField(max_length=200)


class VerifyView(APIView):
    """POST: the checkout's reply. The signature proves the gateway took the money for this order."""

    permission_classes = [IsAppUser]

    def post(self, request):
        form = VerifySerializer(data=request.data)
        form.is_valid(raise_exception=True)
        data = form.validated_data
        payment = my_payment(request, data['orderId'])
        if not gateways.get(payment.gateway).payment_ok(payment.order_id, data['paymentId'], data['signature']):
            log.warning('Payment %s: signature did not match', payment.order_id)
            return error('bad_signature', 'The payment could not be checked. If money was taken, it will be confirmed or refunded.')
        payment = flow.confirm(payment, data['paymentId'], 'checkout')
        return outcome(payment, request)


class CancelView(APIView):
    """POST {reason}: the checkout was closed, or the payment failed and the user gave up."""

    permission_classes = [IsAppUser]

    def post(self, request, order_id):
        payment = my_payment(request, order_id)
        reason = str(request.data.get('reason', '') or 'Cancelled')[:200]
        flow.fail(payment, reason)
        return outcome(payment, request)


class PaymentView(APIView):
    """GET: one of my payments. A payment still waiting is checked with the gateway (a browser closed
    after paying), at most once every 20 seconds per payment."""

    permission_classes = [IsAppUser]

    def get(self, request, order_id):
        payment = my_payment(request, order_id)
        if payment.status in (Payment.Status.CREATED, Payment.Status.FAILED) and timezone.now() - payment.updated_at > CHECK_AFTER:
            try:
                payment = flow.check(payment)
            except flow.PaymentProblem:
                pass  # the gateway is unreachable: show what we know
            Payment.objects.filter(pk=payment.pk).update(updated_at=timezone.now())
        return outcome(payment, request)


class MyPaymentsView(APIView):
    permission_classes = [IsAppUser]

    def get(self, request):
        return Response(PaymentSerializer(Payment.objects.filter(user=request.user)[:50], many=True).data)


class SimulatorPayView(APIView):
    """POST {orderId, outcome}: the test checkout's "Pay" or "Fail" button (simulator payments only)."""

    permission_classes = [IsAppUser]

    def post(self, request):
        payment = my_payment(request, str(request.data.get('orderId', ''))[:40])
        if payment.gateway != 'simulator':
            return error('not_a_test_payment', 'This is not a test payment.', status.HTTP_404_NOT_FOUND)
        try:
            return Response(gateways.Simulator().pay(payment.order_id, request.data.get('outcome') != 'failure'))
        except gateways.GatewayError as problem:
            return error(problem.code, problem.message)


class WebhookView(APIView):
    """POST from Razorpay. Confirms payments the browser never reported (closed tab, lost network)."""

    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        body = request.body
        gateway = gateways.get('razorpay')
        if not gateway.webhook_ok(body, request.headers.get('X-Razorpay-Signature', '')):
            return error('bad_signature', 'Signature does not match.')
        try:
            event = json.loads(body)
            entity = event['payload']['payment']['entity']
        except (ValueError, KeyError, TypeError):
            return Response({'ok': True, 'ignored': True})
        payment = Payment.objects.filter(order_id=entity.get('order_id') or '', gateway='razorpay').first()
        if payment is None:
            return Response({'ok': True, 'ignored': True})
        kind = event.get('event')
        if kind in ('payment.captured', 'order.paid'):
            if entity.get('amount') != payment.amount_paise:
                log.error('Webhook for %s: amount %s does not match %s', payment.order_id, entity.get('amount'), payment.amount_paise)
                return Response({'ok': True, 'ignored': True})
            flow.confirm(payment, entity['id'], 'webhook')
        elif kind == 'payment.failed':
            flow.fail(payment, entity.get('error_description') or 'Payment failed')
        return Response({'ok': True})

