"""Payments: checkout, signature checks, giving credits and boosts once, webhook, refunds (payments/)."""
import io
import json
from datetime import timedelta
from unittest import mock

from django.conf import settings
from django.core.cache import cache
from django.core.checks import run_checks
from django.test import TestCase, override_settings
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import RefreshToken

from accounts.models import User
from adminpanel.models import Activity
from buyers.models import CreditEntry
from listings.models import BoostRun, Listing
from notifications.models import Notification
from payments import flow
from payments.gateway import Simulator, sign
from payments.models import Payment

STRONG = 'Kh3t!-Mandi-2026'
STARTER = settings.CONTACT_PACKS['starter']['price']   # rupees; read from settings so a price change does not break tests
LOCMEM = {'default': {'BACKEND': 'django.core.cache.backends.locmem.LocMemCache'}}


@override_settings(PAYMENT_GATEWAY='simulator', PAYMENTS_TEST_MODE=True, CACHES=LOCMEM)
class PaymentTests(TestCase):
    def setUp(self):
        cache.clear()
        self.client = APIClient()
        self.farmer = User.objects.create_user(phone='+919876500401', role='farmer', name='Ramesh', district='Nashik')
        self.buyer = User.objects.create_user(phone='+919876500402', role='buyer', name='Asha Traders', district='Pune')
        self.other = User.objects.create_user(phone='+919876500403', role='buyer', name='Ravi')
        self.boss = User.objects.create_superuser(phone='+919800000401', password=STRONG, name='Boss', email='boss@example.com')
        self.sunil = User.objects.create_user(phone='+919800000402', password=STRONG, role='staff', name='Sunil', email='s@example.com')
        self.onion = Listing.objects.create(owner=self.farmer, category='vegetables', variety='Nashik Red Onion', grade='A', quantity=10,
                                            unit='quintal', price=2000, location='Nashik', delivery='pickup')

    def login(self, user):
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {RefreshToken.for_user(user).access_token}')

    def order(self, user=None, **body):
        self.login(user or self.buyer)
        return self.client.post(reverse('payments:orders'), {'kind': 'pack', 'item': 'standard', **body}, format='json')

    def pay(self, order_id, outcome='success'):
        return self.client.post(reverse('payments:simulator-pay'), {'orderId': order_id, 'outcome': outcome}, format='json')

    def verify(self, reply):
        return self.client.post(reverse('payments:verify'), {
            'orderId': reply['razorpay_order_id'], 'paymentId': reply['razorpay_payment_id'], 'signature': reply['razorpay_signature'],
        }, format='json')

    def buy(self, user=None, **body):
        """order -> simulator pay -> verify; returns the verify response."""
        response = self.order(user, **body)
        self.assertEqual(response.status_code, 201, response.data)
        return self.verify(self.pay(response.data['checkout']['orderId']).data)

    # ---------- prices and orders ----------

    def test_config_has_prices_from_settings(self):
        data = self.client.get(reverse('payments:config')).data
        self.assertEqual((data['gateway'], data['testMode'], data['available'], data['keyId']), ('simulator', True, True, None))
        self.assertEqual({p['id']: p['price'] for p in data['packs']}, {pid: p['price'] for pid, p in settings.CONTACT_PACKS.items()})
        self.assertEqual(data['boostPlans'][0], {'id': 'quick', 'hours': 15, 'price': 49})

    def test_the_price_always_comes_from_the_server(self):
        response = self.order(amount=1)
        self.assertEqual(response.status_code, 201, response.data)
        payment = Payment.objects.get()
        self.assertEqual((payment.amount, payment.status, payment.test, payment.gateway), (1599, 'created', True, 'simulator'))
        checkout = response.data['checkout']
        self.assertEqual((checkout['amount'], checkout['currency'], checkout['orderId']), (159900, 'INR', payment.order_id))
        self.assertTrue(payment.order_id.startswith('order_SIM'))
        self.assertEqual((payment.user_name, payment.user_phone), ('Asha Traders', '+919876500402'))

    def test_who_can_buy_what(self):
        self.assertEqual(self.order(item='gold').status_code, 404)
        self.assertEqual(self.order(self.farmer).data['code'], 'buyers_only')
        self.assertEqual(self.order(self.buyer, kind='boost', item='quick', listingId=self.onion.pk).status_code, 404)
        self.assertEqual(self.order(self.sunil).status_code, 403)
        self.client.credentials()
        self.assertEqual(self.client.post(reverse('payments:orders'), {'kind': 'pack', 'item': 'starter'}, format='json').status_code, 401)
        self.assertFalse(Payment.objects.exists())

    # ---------- paying for a pack ----------

    def test_paying_for_a_pack_gives_the_credits_once(self):
        response = self.buy()
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual((response.data['credits'], response.data['payment']['status']), (20, 'paid'))
        payment = Payment.objects.get()
        self.assertEqual((payment.confirmed_by, payment.result), ('checkout', {'credits': 20, 'balance': 20}))
        entry = CreditEntry.objects.get()
        self.assertEqual((entry.reason, entry.change, entry.amount_paid, entry.test_mode, entry.payment_id), ('pack', 20, 1599, True, payment.pk))
        # The same reply again (a double tap, or the webhook arriving too) changes nothing.
        reply = {'razorpay_order_id': payment.order_id, 'razorpay_payment_id': payment.payment_id,
                 'razorpay_signature': sign(Simulator().key_secret, f'{payment.order_id}|{payment.payment_id}')}
        self.assertEqual(self.verify(reply).status_code, 200)
        flow.confirm(payment, payment.payment_id, 'webhook')
        self.buyer.refresh_from_db()
        self.assertEqual((self.buyer.contact_credits, CreditEntry.objects.count()), (20, 1))
        self.assertTrue(Notification.objects.filter(user=self.sunil, kind='pack_bought').exists())

    def test_a_wrong_signature_gives_nothing(self):
        order_id = self.order().data['checkout']['orderId']
        reply = self.pay(order_id).data
        reply['razorpay_signature'] = '0' * 64
        response = self.verify(reply)
        self.assertEqual((response.status_code, response.data['code']), (400, 'bad_signature'))
        reply = self.pay(order_id).data
        reply['razorpay_payment_id'] = 'pay_SIMFAKE000000'  # a signature for another payment
        self.assertEqual(self.verify(reply).status_code, 400)
        self.buyer.refresh_from_db()
        self.assertEqual((self.buyer.contact_credits, Payment.objects.get().status), (0, 'created'))

    def test_only_my_own_orders(self):
        order_id = self.order().data['checkout']['orderId']
        reply = self.pay(order_id).data
        self.login(self.other)
        self.assertEqual(self.verify(reply).status_code, 404)
        self.assertEqual(self.pay(order_id).status_code, 404)
        self.assertEqual(self.client.get(reverse('payments:order', args=[order_id])).status_code, 404)
        self.assertEqual(self.client.post(reverse('payments:cancel', args=[order_id])).status_code, 404)

    def test_a_failed_payment_and_a_retry(self):
        order_id = self.order().data['checkout']['orderId']
        failed = self.pay(order_id, 'failure').data
        self.assertEqual(failed['error']['description'], 'Test payment declined.')
        response = self.client.post(reverse('payments:cancel', args=[order_id]), {'reason': 'Test payment declined.'}, format='json')
        self.assertEqual((response.data['payment']['status'], response.data['payment']['failureReason']), ('failed', 'Test payment declined.'))
        # Razorpay lets the user try again in the same checkout; money taken later still counts.
        response = self.verify(self.pay(order_id).data)
        self.assertEqual((response.data['payment']['status'], response.data['credits']), ('paid', 20))
        # Closing the checkout after paying does not undo it.
        self.client.post(reverse('payments:cancel', args=[order_id]), {'reason': 'closed'}, format='json')
        self.assertEqual(Payment.objects.get().status, 'paid')

    def test_a_closed_browser_is_caught_up_by_checking_the_gateway(self):
        order_id = self.order().data['checkout']['orderId']
        self.pay(order_id)  # paid, but the browser never sent the reply
        url = reverse('payments:order', args=[order_id])
        self.assertEqual(self.client.get(url).data['payment']['status'], 'created')  # checked at most every 20 seconds
        Payment.objects.update(updated_at=timezone.now() - timedelta(minutes=1))
        data = self.client.get(url).data
        self.assertEqual((data['payment']['status'], data['credits']), ('paid', 20))
        self.assertEqual(Payment.objects.get().confirmed_by, 'check')

    def test_abandoned_checkouts(self):
        self.order()
        Payment.objects.update(created_at=timezone.now() - timedelta(hours=1))
        mine = self.client.get(reverse('payments:mine')).data
        self.assertEqual(mine[0]['status'], 'abandoned')

    # ---------- boosts ----------

    def test_paying_for_a_boost(self):
        response = self.buy(self.farmer, kind='boost', item='day', listingId=self.onion.pk)
        self.assertEqual(response.status_code, 200, response.data)
        payment = Payment.objects.get()
        self.assertEqual((payment.amount, payment.listing_title, payment.result['hours']), (89, self.onion.title, 30))
        self.onion.refresh_from_db()
        self.assertTrue(self.onion.is_boosted)
        self.assertEqual(BoostRun.objects.get().hours_paid, 30)
        self.assertTrue(Notification.objects.filter(user=self.sunil, kind='boost_bought').exists())

    def test_boost_rules_are_checked_before_paying(self):
        other = Listing.objects.create(owner=self.farmer, category='vegetables', variety='Nashik Red Onion', grade='B', quantity=5,
                                       unit='quintal', price=1800, location='Nashik', delivery='pickup')
        self.buy(self.farmer, kind='boost', item='quick', listingId=self.onion.pk)
        self.assertEqual(self.order(self.farmer, kind='boost', item='quick', listingId=other.pk).data['code'], 'boost_same_crop')
        Listing.objects.filter(pk=other.pk).update(status=Listing.Status.INACTIVE)
        self.assertEqual(self.order(self.farmer, kind='boost', item='quick', listingId=other.pk).data['code'], 'listing_not_active')
        for _ in range(2):
            self.buy(self.farmer, kind='boost', item='weekend', listingId=self.onion.pk)
        self.assertEqual(self.order(self.farmer, kind='boost', item='weekend', listingId=self.onion.pk).data['code'], 'boost_too_long')
        self.assertEqual(self.order(self.farmer, kind='boost', item='rocket', listingId=self.onion.pk).status_code, 404)

    def test_a_boost_that_cannot_be_given_any_more_is_refunded_at_once(self):
        order_id = self.order(self.farmer, kind='boost', item='quick', listingId=self.onion.pk).data['checkout']['orderId']
        reply = self.pay(order_id).data
        Listing.objects.filter(pk=self.onion.pk).update(status=Listing.Status.INACTIVE)  # hidden while paying
        response = self.verify(reply)
        self.assertEqual(response.data['payment']['status'], 'refunded')
        payment = Payment.objects.get()
        self.assertEqual((payment.refunded_by_name, payment.fulfilled_at), ('Automatic', None))
        self.assertIn('Only live listings', payment.refund_note)
        self.assertFalse(BoostRun.objects.exists())
        self.assertTrue(Notification.objects.filter(user=self.farmer, kind='payment_refunded').exists())

    # ---------- refunds ----------

    def refund(self, payment, user=None, note='Paid twice by mistake'):
        self.login(user or self.boss)
        return self.client.post(reverse('adminpanel:payment-refund', args=[payment.pk]), {'note': note}, format='json')

    def test_refunding_a_pack_takes_back_the_credits_left(self):
        self.buy()
        payment = Payment.objects.get()
        self.buyer.contact_credits = 7  # used 13 of the 20
        self.buyer.save(update_fields=['contact_credits'])
        self.assertEqual(self.refund(payment, self.sunil).status_code, 403)  # Super Admins only
        self.assertEqual(self.refund(payment, note='').status_code, 400)
        response = self.refund(payment)
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual((response.data['status'], response.data['refundResult'], response.data['refundedBy']), ('refunded', {'credits': 7}, 'Boss'))
        self.assertTrue(response.data['refundId'].startswith('rfnd_SIM'))
        self.buyer.refresh_from_db()
        self.assertEqual(self.buyer.contact_credits, 0)
        self.assertEqual(CreditEntry.objects.get(reason='refund').change, -7)
        self.assertEqual(Activity.objects.get().action, 'payment_refunded')
        note = Notification.objects.get(user=self.buyer, kind='payment_refunded')
        self.assertEqual((note.data['amount'], note.data['credits']), (1599, 7))
        self.assertEqual(self.refund(payment).status_code, 409)  # only once

    def test_refunding_a_boost_ends_it_early(self):
        self.buy(self.farmer, kind='boost', item='day', listingId=self.onion.pk)
        response = self.refund(Payment.objects.get())
        self.assertEqual(response.data['refundResult'], {'hours': 30.0})
        self.onion.refresh_from_db()
        self.assertFalse(self.onion.is_boosted)
        self.assertEqual(BoostRun.objects.get().hours_paid, 0)

    def test_only_paid_payments_can_be_refunded(self):
        self.order()
        self.assertEqual(self.refund(Payment.objects.get()).status_code, 409)

    # ---------- admin ----------

    def test_admin_list_detail_and_summary(self):
        self.buy()
        self.order(item='starter')
        self.login(self.sunil)
        rows = self.client.get(reverse('adminpanel:payments')).data['results']
        self.assertEqual([r['status'] for r in rows], ['created', 'paid'])
        self.assertEqual(rows[1]['user'], {'id': self.buyer.pk, 'name': 'Asha Traders', 'phone': '+919876500402', 'role': 'buyer'})
        self.assertEqual(len(self.client.get(reverse('adminpanel:payments'), {'status': 'paid'}).data['results']), 1)
        self.assertEqual(len(self.client.get(reverse('adminpanel:payments'), {'q': 'asha'}).data['results']), 2)
        detail = self.client.get(reverse('adminpanel:payment', args=[Payment.objects.get(status='paid').pk])).data
        self.assertEqual(detail['creditEntries'][0]['change'], 20)
        summary = self.client.get(reverse('adminpanel:payment-summary')).data
        self.assertEqual((summary['received'], summary['testValue'], summary['paid'], summary['testMode']), (0, 1599, 1, True))
        self.login(self.buyer)
        self.assertEqual(self.client.get(reverse('adminpanel:payments')).status_code, 403)

    def test_staff_check_confirms_a_paid_order(self):
        order_id = self.order().data['checkout']['orderId']
        self.pay(order_id)
        self.login(self.sunil)
        response = self.client.post(reverse('adminpanel:payment-check', args=[Payment.objects.get().pk]))
        self.assertEqual((response.data['status'], response.data['confirmedBy']), ('paid', 'check'))

    def test_deleted_account_keeps_the_payment(self):
        self.buy()
        self.buyer.delete()
        payment = Payment.objects.get()
        self.assertEqual((payment.user, payment.user_name, payment.status), (None, 'Asha Traders', 'paid'))

    # ---------- test-mode shortcuts ----------

    def test_test_mode_shortcuts_also_record_payments(self):
        self.login(self.buyer)
        response = self.client.post(reverse('buyers:buy-pack', args=['starter']))
        self.assertEqual(response.data, {'credits': 1, 'added': 1})
        self.login(self.farmer)
        self.assertEqual(self.client.post(reverse('listings:boost', args=[self.onion.pk]), {'plan': 'quick'}, format='json').status_code, 200)
        self.assertEqual(sorted(Payment.objects.values_list('kind', 'status', 'test')), [('boost', 'paid', True), ('pack', 'paid', True)])
        with self.settings(PAYMENTS_TEST_MODE=False):
            self.assertEqual(self.client.post(reverse('listings:boost', args=[self.onion.pk]), {'plan': 'quick'}, format='json').status_code, 403)


WEBHOOK_SECRET = 'whsec_test'


@override_settings(PAYMENT_GATEWAY='razorpay', PAYMENTS_TEST_MODE=False, RAZORPAY_KEY_ID='rzp_test_key', RAZORPAY_KEY_SECRET='key_secret',
                   RAZORPAY_WEBHOOK_SECRET=WEBHOOK_SECRET, CACHES=LOCMEM)
class RazorpayTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.buyer = User.objects.create_user(phone='+919876500411', role='buyer', name='Asha')
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {RefreshToken.for_user(self.buyer).access_token}')

    def fake_razorpay(self, reply):
        sent = []

        def urlopen(request, timeout):
            sent.append(request)
            return io.BytesIO(json.dumps(reply).encode())
        return sent, mock.patch('payments.gateway.urllib.request.urlopen', urlopen)

    def start(self):
        sent, patch = self.fake_razorpay({'id': 'order_RZP0000000001', 'amount': STARTER * 100, 'status': 'created'})
        with patch:
            response = self.client.post(reverse('payments:orders'), {'kind': 'pack', 'item': 'starter'}, format='json')
        return response, sent

    def test_an_order_is_made_on_razorpay(self):
        response, sent = self.start()
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual((response.data['checkout']['keyId'], response.data['checkout']['orderId']), ('rzp_test_key', 'order_RZP0000000001'))
        body = json.loads(sent[0].data)
        self.assertEqual((sent[0].full_url, body['amount'], body['currency']), ('https://api.razorpay.com/v1/orders', STARTER * 100, 'INR'))
        self.assertTrue(sent[0].headers['Authorization'].startswith('Basic '))
        self.assertFalse(Payment.objects.get().test)
        # Only the simulator has a "pay" button.
        self.assertEqual(self.client.post(reverse('payments:simulator-pay'), {'orderId': 'order_RZP0000000001'}, format='json').status_code, 404)

    def test_checkout_signature_with_the_key_secret(self):
        self.start()
        good = sign('key_secret', 'order_RZP0000000001|pay_RZP0000000001')
        bad = self.client.post(reverse('payments:verify'), {'orderId': 'order_RZP0000000001', 'paymentId': 'pay_RZP0000000001', 'signature': 'x' * 64}, format='json')
        self.assertEqual(bad.status_code, 400)
        ok = self.client.post(reverse('payments:verify'), {'orderId': 'order_RZP0000000001', 'paymentId': 'pay_RZP0000000001', 'signature': good}, format='json')
        self.assertEqual((ok.data['payment']['status'], ok.data['credits']), ('paid', 1))
        entry = CreditEntry.objects.get()
        self.assertEqual((entry.amount_paid, entry.test_mode), (STARTER, False))

    def webhook(self, event, amount=STARTER * 100, secret=WEBHOOK_SECRET):
        body = json.dumps({'event': event, 'payload': {'payment': {'entity': {
            'id': 'pay_RZP0000000002', 'order_id': 'order_RZP0000000001', 'amount': amount, 'status': 'captured', 'error_description': 'Bank declined',
        }}}}).encode()
        self.client.credentials()
        return self.client.generic('POST', reverse('payments:webhook'), body, content_type='application/json',
                                   HTTP_X_RAZORPAY_SIGNATURE=sign(secret, body))

    def test_the_webhook_confirms_a_payment_the_browser_never_reported(self):
        self.start()
        self.assertEqual(self.webhook('payment.captured', secret='wrong').status_code, 400)
        self.assertEqual(self.webhook('payment.captured', amount=1).status_code, 200)  # amount does not match: ignored
        self.assertEqual(Payment.objects.get().status, 'created')
        self.assertEqual(self.webhook('payment.captured').status_code, 200)
        self.assertEqual(self.webhook('order.paid').status_code, 200)  # both events arrive: still once
        payment = Payment.objects.get()
        self.assertEqual((payment.status, payment.confirmed_by, payment.payment_id), ('paid', 'webhook', 'pay_RZP0000000002'))
        self.buyer.refresh_from_db()
        self.assertEqual(self.buyer.contact_credits, 1)

    def test_the_webhook_marks_failed_payments(self):
        self.start()
        self.webhook('payment.failed')
        self.assertEqual((Payment.objects.get().status, Payment.objects.get().failure_reason), ('failed', 'Bank declined'))

    def test_no_keys_means_no_checkout(self):
        with self.settings(RAZORPAY_KEY_ID='', RAZORPAY_KEY_SECRET=''):
            response = self.client.post(reverse('payments:orders'), {'kind': 'pack', 'item': 'starter'}, format='json')
        self.assertEqual((response.status_code, response.data['code']), (503, 'payments_unavailable'))

    def test_razorpay_errors_are_reported(self):
        def refuse(request, timeout):
            import urllib.error
            raise urllib.error.HTTPError(request.full_url, 400, 'Bad', {}, io.BytesIO(b'{"error": {"description": "Amount too small"}}'))
        with mock.patch('payments.gateway.urllib.request.urlopen', refuse):
            response = self.client.post(reverse('payments:orders'), {'kind': 'pack', 'item': 'starter'}, format='json')
        self.assertEqual((response.status_code, response.data['detail']), (502, 'Amount too small'))
        self.assertFalse(Payment.objects.exists())


class GatewayCheckTests(TestCase):
    def ids(self):
        return {problem.id for problem in run_checks() if problem.id.startswith('payments.')}

    def test_warns_before_giving_things_away(self):
        with self.settings(PAYMENT_GATEWAY='simulator', DEBUG=False):
            self.assertIn('payments.W001', self.ids())
        with self.settings(PAYMENT_GATEWAY='razorpay', RAZORPAY_KEY_ID='', RAZORPAY_KEY_SECRET=''):
            self.assertIn('payments.W002', self.ids())
        with self.settings(PAYMENT_GATEWAY='razorpay', RAZORPAY_KEY_ID='k', RAZORPAY_KEY_SECRET='s', DEBUG=False):
            self.assertEqual(self.ids(), set())
