"""Talking to the payment gateway (docs/Payments-Module.md, "The gateway").

Razorpay is called over its REST API with the standard library (no extra package). The simulator
follows the same steps and signs with the same HMAC-SHA256 rule, so the whole flow, signature checks
included, runs the same way before real keys are added.

    gateway = get()
    order_id = gateway.create_order(amount_paise, receipt, notes)
    gateway.payment_ok(order_id, payment_id, signature)     # the checkout's reply
    gateway.webhook_ok(raw_body, signature)                  # Razorpay's webhook
    gateway.order_payments(order_id)                         # what happened to an order
    gateway.refund(payment_id, amount_paise)                 # money back
"""
import base64
import hashlib
import hmac
import json
import logging
import secrets
import urllib.error
import urllib.request

from django.conf import settings
from django.core.cache import cache

log = logging.getLogger(__name__)
API = 'https://api.razorpay.com/v1'
TIMEOUT = 15  # seconds


class GatewayError(Exception):
    """The gateway could not be reached or said no. `message` is safe to show to staff."""

    def __init__(self, message, code='gateway_error'):
        super().__init__(message)
        self.message, self.code = message, code


def sign(secret, message):
    """Razorpay's signature: hex HMAC-SHA256 of the message with the secret."""
    data = message if isinstance(message, bytes) else message.encode()
    return hmac.new(secret.encode(), data, hashlib.sha256).hexdigest()


def same(expected, given):
    return isinstance(given, str) and hmac.compare_digest(expected, given)


class Razorpay:
    name = 'razorpay'
    test = False

    def __init__(self, key_id, key_secret, webhook_secret):
        self.key_id, self.key_secret, self.webhook_secret = key_id, key_secret, webhook_secret

    @property
    def available(self):
        return bool(self.key_id and self.key_secret)

    def call(self, method, path, body=None):
        if not self.available:
            raise GatewayError('Online payment is not set up yet.', 'payments_unavailable')
        auth = base64.b64encode(f'{self.key_id}:{self.key_secret}'.encode()).decode()
        request = urllib.request.Request(
            API + path, method=method, data=json.dumps(body).encode() if body is not None else None,
            headers={'Authorization': f'Basic {auth}', 'Content-Type': 'application/json'},
        )
        try:
            with urllib.request.urlopen(request, timeout=TIMEOUT) as response:
                return json.loads(response.read() or b'{}')
        except urllib.error.HTTPError as problem:
            try:
                detail = json.loads(problem.read()).get('error', {}).get('description', '')
            except ValueError:
                detail = ''
            log.warning('Razorpay %s %s failed: %s %s', method, path, problem.code, detail)
            raise GatewayError(detail or 'The payment gateway refused the request.') from problem
        except (urllib.error.URLError, TimeoutError, ValueError) as problem:
            log.warning('Razorpay %s %s could not be reached: %s', method, path, problem)
            raise GatewayError('Could not reach the payment gateway. Try again.') from problem

    def create_order(self, amount_paise, receipt, notes):
        body = {'amount': amount_paise, 'currency': 'INR', 'receipt': receipt, 'notes': notes, 'payment_capture': 1}
        return self.call('POST', '/orders', body)['id']

    def order_payments(self, order_id):
        """[{id, status (created|authorized|captured|refunded|failed), amount, error}] for an order."""
        items = self.call('GET', f'/orders/{order_id}/payments').get('items', [])
        return [{'id': p['id'], 'status': p['status'], 'amount': p.get('amount'), 'error': p.get('error_description') or ''} for p in items]

    def refund(self, payment_id, amount_paise, notes=None):
        return self.call('POST', f'/payments/{payment_id}/refund', {'amount': amount_paise, 'notes': notes or {}})['id']

    def payment_ok(self, order_id, payment_id, signature):
        return bool(self.key_secret) and same(sign(self.key_secret, f'{order_id}|{payment_id}'), signature)

    def webhook_ok(self, body, signature):
        return bool(self.webhook_secret) and same(sign(self.webhook_secret, body), signature)

    def checkout(self):
        """What the website needs to open Razorpay's checkout."""
        return {'keyId': self.key_id}


class Simulator(Razorpay):
    """A stand-in for Razorpay: orders and payments live in the cache for a day, nothing is charged.
    Its secret is made from SECRET_KEY, so signatures cannot be made without the server."""

    name = 'simulator'
    test = True
    KEEP = 24 * 60 * 60

    def __init__(self):
        secret = sign(settings.SECRET_KEY, 'payments-simulator')
        super().__init__('rzp_test_simulator', secret, secret)

    @property
    def available(self):
        return True

    @staticmethod
    def new_id(prefix):
        return f'{prefix}_SIM{secrets.token_hex(6).upper()}'

    def create_order(self, amount_paise, receipt, notes):
        order_id = self.new_id('order')
        cache.set(f'paysim:{order_id}', {'amount': amount_paise, 'payments': []}, self.KEEP)
        return order_id

    def pay(self, order_id, succeed=True):
        """What the checkout would send back: a signed payment, or a failed one."""
        order = cache.get(f'paysim:{order_id}')
        if order is None:
            raise GatewayError('This test order has expired. Start again.', 'order_expired')
        payment = {'id': self.new_id('pay'), 'status': 'captured' if succeed else 'failed', 'amount': order['amount'],
                   'error': '' if succeed else 'Test payment declined.'}
        order['payments'].append(payment)
        cache.set(f'paysim:{order_id}', order, self.KEEP)
        if not succeed:
            return {'error': {'code': 'BAD_REQUEST_ERROR', 'description': payment['error'], 'metadata': {'order_id': order_id, 'payment_id': payment['id']}}}
        return {
            'razorpay_order_id': order_id, 'razorpay_payment_id': payment['id'],
            'razorpay_signature': sign(self.key_secret, f'{order_id}|{payment["id"]}'),
        }

    def order_payments(self, order_id):
        return list((cache.get(f'paysim:{order_id}') or {}).get('payments', []))

    def refund(self, payment_id, amount_paise, notes=None):
        return self.new_id('rfnd')

    def checkout(self):
        return {'keyId': None}


def get(name=None):
    """The gateway new checkouts use (settings.PAYMENT_GATEWAY), or the one a payment was made with."""
    name = name or settings.PAYMENT_GATEWAY
    if name == 'simulator':
        return Simulator()
    return Razorpay(settings.RAZORPAY_KEY_ID, settings.RAZORPAY_KEY_SECRET, settings.RAZORPAY_WEBHOOK_SECRET)
