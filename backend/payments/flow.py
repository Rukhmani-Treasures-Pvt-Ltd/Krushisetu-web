"""The payment steps (docs/Payments-Module.md):

    start()    -> a gateway order and a "created" Payment (the price always comes from settings)
    confirm()  -> the money is confirmed: mark paid and give the credits or boost, exactly once
    fail()     -> the checkout was closed or the payment failed
    refund()   -> staff give the money back and take back what is left of the purchase
    check()    -> ask the gateway what happened to an order (a browser closed after paying)
    quick_buy()-> test mode: the whole flow on the simulator in one step (dev tools and tests)
"""
import logging
import secrets

from django.conf import settings
from django.db import transaction
from django.utils import timezone

from accounts.models import User
from buyers.credits import change_credits, locked_user
from buyers.models import CreditEntry
from listings import boosting
from listings.models import Listing
from notifications import send as alerts

from . import gateway as gateways
from .models import Payment

log = logging.getLogger(__name__)


class PaymentProblem(Exception):
    def __init__(self, code, message, status=400):
        super().__init__(message)
        self.code, self.message, self.status = code, message, status


def price(kind, item):
    """(amount in rupees, what it gives) for a pack or a boost plan. Raises PaymentProblem."""
    if kind == Payment.Kind.PACK and item in settings.CONTACT_PACKS:
        pack = settings.CONTACT_PACKS[item]
        return pack['price'], {'contacts': pack['contacts']}
    if kind == Payment.Kind.BOOST and item in settings.BOOST_PLANS and item in settings.BOOST_PRICES:
        return settings.BOOST_PRICES[item], {'hours': settings.BOOST_PLANS[item]}
    raise PaymentProblem('unknown_item', 'This pack or plan does not exist.', 404)


def describe(payment):
    if payment.kind == Payment.Kind.PACK:
        return f'{payment.item.title()} contact pack'
    return f'{payment.item.title()} boost: {payment.listing_title}'


def start(user, kind, item, listing=None, gateway=None):
    """Checks the purchase and makes a gateway order. Returns the new Payment. Raises PaymentProblem."""
    gateway = gateway or gateways.get()
    amount, _ = price(kind, item)
    if kind == Payment.Kind.PACK and user.role != User.Role.BUYER:
        raise PaymentProblem('buyers_only', 'Only buyer accounts can buy contact packs.', 403)
    if kind == Payment.Kind.BOOST:
        if user.role != User.Role.FARMER or listing is None or listing.owner_id != user.pk:
            raise PaymentProblem('not_your_listing', 'You can only boost your own listings.', 404)
        try:
            boosting.check(listing, item)
        except boosting.BoostError as problem:
            raise PaymentProblem(problem.code, problem.message) from problem
    if not gateway.available:
        raise PaymentProblem('payments_unavailable', 'Online payment is not available right now. Please try again later.', 503)
    receipt = f'ks-{kind}-{secrets.token_hex(6)}'
    notes = {'kind': kind, 'item': item, 'user': str(user.pk), **({'listing': str(listing.pk)} if listing else {})}
    try:
        order_id = gateway.create_order(amount * 100, receipt, notes)
    except gateways.GatewayError as problem:
        raise PaymentProblem(problem.code, problem.message, 502) from problem
    return Payment.objects.create(
        user=user, user_name=user.name[:80], user_phone=user.phone, kind=kind, item=item, amount=amount,
        listing=listing, listing_title=(listing.title[:120] if listing else ''),
        gateway=gateway.name, test=gateway.test, order_id=order_id,
    )


def give(payment):
    """Gives what was paid for. Runs inside confirm()'s transaction. Raises boosting.BoostError."""
    if payment.user_id is None:
        raise boosting.BoostError('account_deleted', 'The account was deleted before the payment arrived.')
    if payment.kind == Payment.Kind.PACK:
        contacts = settings.CONTACT_PACKS[payment.item]['contacts']
        entry = change_credits(
            payment.user_id, contacts, CreditEntry.Reason.PACK, pack=payment.item, amount_paid=payment.amount,
            test_mode=payment.test, payment=payment,
        )
        return {'credits': contacts, 'balance': entry.balance_after}
    if payment.listing_id is None:
        raise boosting.BoostError('listing_deleted', 'The listing was deleted before the payment arrived.')
    _, until = boosting.apply(payment.listing_id, payment.item)
    return {'hours': settings.BOOST_PLANS[payment.item], 'until': until.isoformat()}


def confirm(payment, payment_id, by):
    """The gateway confirmed the money for this payment (signature checked, or the webhook). Idempotent:
    a second confirmation (checkout and webhook both arrive) changes nothing. If what was bought can no
    longer be given (the listing was hidden meanwhile), the money is refunded at once."""
    problem = None
    with transaction.atomic():
        payment = Payment.objects.select_for_update().get(pk=payment.pk)
        if payment.status in (Payment.Status.PAID, Payment.Status.REFUNDED):
            return payment
        payment.payment_id, payment.status, payment.paid_at, payment.confirmed_by = payment_id, Payment.Status.PAID, timezone.now(), by
        payment.failure_reason = ''
        try:
            with transaction.atomic():
                payment.result = give(payment)
                payment.fulfilled_at = timezone.now()
        except boosting.BoostError as error:
            problem = error
        payment.save()
    if problem:
        log.warning('Payment %s was paid but could not be given (%s); refunding', payment.order_id, problem.code)
        return refund(payment, None, f'Refunded automatically: {problem.message}')
    tell_staff(payment)
    return payment


def tell_staff(payment):
    user = User.objects.filter(pk=payment.user_id).first()
    if payment.kind == Payment.Kind.PACK and user:
        alerts.pack_bought(user, payment.item, payment.result.get('credits', 0), test_mode=payment.test)
    elif payment.kind == Payment.Kind.BOOST and payment.listing_id:
        listing = Listing.objects.select_related('owner').filter(pk=payment.listing_id).first()
        if listing and listing.boosted_until:
            alerts.boost_bought(listing, payment.item, listing.boosted_until, test_mode=payment.test)


def fail(payment, reason):
    """The checkout ended without a payment. Only a payment still waiting changes."""
    updated = Payment.objects.filter(pk=payment.pk, status=Payment.Status.CREATED).update(
        status=Payment.Status.FAILED, failure_reason=(reason or 'Cancelled')[:200], updated_at=timezone.now(),
    )
    payment.refresh_from_db()
    return bool(updated)


def check(payment):
    """Asks the gateway about the order and confirms or fails the payment to match. Returns the payment."""
    if payment.status in (Payment.Status.PAID, Payment.Status.REFUNDED):
        return payment
    try:
        found = gateways.get(payment.gateway).order_payments(payment.order_id)
    except gateways.GatewayError as problem:
        raise PaymentProblem(problem.code, problem.message, 502) from problem
    paid = next((p for p in found if p['status'] in ('captured', 'authorized') and p.get('amount') in (None, payment.amount_paise)), None)
    if paid:
        return confirm(payment, paid['id'], 'check')
    failed = next((p for p in reversed(found) if p['status'] == 'failed'), None)
    if failed and payment.status == Payment.Status.CREATED:
        fail(payment, failed['error'] or 'Payment failed')
    return payment


def refund(payment, staff, note):
    """Gives the money back (whole amount) and takes back what is left of the purchase: the pack's
    credits the buyer still has, or the boost hours not used yet. `staff` is None for automatic
    refunds. Raises PaymentProblem."""
    with transaction.atomic():
        payment = Payment.objects.select_for_update().get(pk=payment.pk)
        if payment.status != Payment.Status.PAID:
            raise PaymentProblem('not_refundable', 'Only paid payments can be refunded.', 409)
        try:
            refund_id = gateways.get(payment.gateway).refund(payment.payment_id, payment.amount_paise, {'reason': note[:200]})
        except gateways.GatewayError as problem:
            raise PaymentProblem(problem.code, problem.message, 502) from problem
        taken = {}
        if payment.fulfilled_at and payment.kind == Payment.Kind.PACK and payment.user_id:
            user = locked_user(payment.user_id)
            credits = min(payment.result.get('credits', 0), user.contact_credits)
            if credits:
                change_credits(user.pk, -credits, CreditEntry.Reason.REFUND, payment=payment, note=f'Refund of the {payment.item} pack'[:200])
            taken = {'credits': credits}
        elif payment.fulfilled_at and payment.kind == Payment.Kind.BOOST and payment.listing_id:
            taken = {'hours': boosting.take_back(payment.listing_id, payment.result.get('hours', 0))}
        payment.status, payment.refund_id, payment.refunded_at = Payment.Status.REFUNDED, refund_id, timezone.now()
        payment.refund_note, payment.refund_result = note[:200], taken
        payment.refunded_by = staff
        payment.refunded_by_name = (staff.name or staff.email)[:80] if staff else 'Automatic'
        payment.save()
    if payment.user_id:
        alerts.payment_refunded(payment)
    return payment


def quick_buy(user, kind, item, listing=None):
    """Test mode only: start, pay on the simulator and confirm in one step. Returns the payment."""
    simulator = gateways.Simulator()
    payment = start(user, kind, item, listing, gateway=simulator)
    reply = simulator.pay(payment.order_id)
    if not simulator.payment_ok(payment.order_id, reply['razorpay_payment_id'], reply['razorpay_signature']):
        raise PaymentProblem('bad_signature', 'The payment could not be checked.')
    return confirm(payment, reply['razorpay_payment_id'], 'checkout')
