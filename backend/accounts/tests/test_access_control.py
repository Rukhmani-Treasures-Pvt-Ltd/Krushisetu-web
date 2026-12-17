"""Access control across the whole API: nobody can read or change another person's data by changing
an id in the URL, each role only reaches its own endpoints, the admin API is staff-only, and phone
numbers only leave the server through a paid unlock."""
from datetime import timedelta

from django.core.cache import cache
from django.urls import URLPattern, URLResolver, get_resolver
from django.utils import timezone
from rest_framework.test import APITestCase
from rest_framework_simplejwt.tokens import RefreshToken

from accounts.models import User
from buyers.credits import change_credits
from listings.models import Listing
from notifications.models import Notification

STRONG = 'Kh3t!-Mandi-2026'
NEVER_OK = range(200, 300)


def make_listing(owner, **fields):
    data = {
        'category': 'wheat', 'variety': 'Sharbati', 'grade': 'A', 'quantity': 50, 'unit': 'quintal', 'price': 2800,
        'state': 'Maharashtra', 'district': 'Nashik', 'taluka': 'Niphad', 'delivery': 'pickup', **fields,
    }
    return Listing.objects.create(owner=owner, **data)


def admin_urls():
    """Every /api/admin/ path, with 1 for ids and a word for slugs."""
    found = []

    def walk(patterns, prefix):
        for p in patterns:
            if isinstance(p, URLResolver):
                walk(p.url_patterns, prefix + str(p.pattern))
            elif isinstance(p, URLPattern):
                path = '/' + prefix + str(p.pattern)
                for kind in ('<int:pk>', '<int:offer_id>'):
                    path = path.replace(kind, '1')
                for kind in ('<slug:screen>', '<slug:source>'):
                    path = path.replace(kind, 'users')
                found.append(path)

    walk(get_resolver().url_patterns, '')
    return [p for p in found if p.startswith('/api/admin/')]


class AccessControlTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.farmer = User.objects.create_user(phone='+919811100001', role='farmer', name='Farmer One', state='Maharashtra', district='Nashik', village='Ahergaon')
        self.other_farmer = User.objects.create_user(phone='+919811100002', role='farmer', name='Farmer Two', state='Maharashtra', district='Pune')
        self.buyer = User.objects.create_user(phone='+919811100003', role='buyer', name='Buyer One', state='Maharashtra', district='Pune')
        self.other_buyer = User.objects.create_user(phone='+919811100004', role='buyer', name='Buyer Two', state='Maharashtra', district='Pune')
        self.staff = User.objects.create_user(phone='+919811100005', password=STRONG, role='staff', name='Staff', email='staff@example.com')
        self.listing = make_listing(self.farmer)
        self.hidden = make_listing(self.farmer, variety='Lokwan', status=Listing.Status.INACTIVE)

    def login(self, user):
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {RefreshToken.for_user(user).access_token}')

    def assertBlocked(self, response, label=''):
        self.assertNotIn(response.status_code, NEVER_OK, f'{label}: {response.status_code} {getattr(response, "data", "")}')

    # ---------- farmers cannot touch each other's listings ----------

    def test_a_farmer_cannot_read_or_change_another_farmers_listing(self):
        self.login(self.other_farmer)
        pk = self.listing.pk
        self.assertBlocked(self.client.patch(f'/api/listings/{pk}/', {'price': 1}, format='multipart'), 'edit')
        self.assertBlocked(self.client.delete(f'/api/listings/{pk}/'), 'delete')
        for path in ('boost-preview', 'boost-report', 'buyers'):
            self.assertBlocked(self.client.get(f'/api/listings/{pk}/{path}/'), path)
        self.assertBlocked(self.client.post(f'/api/listings/{pk}/boost/', {'plan': 'quick'}, format='json'), 'boost')
        # A boost paid for someone else's listing is refused too.
        self.assertBlocked(self.client.post('/api/payments/orders/', {'kind': 'boost', 'item': 'quick', 'listingId': pk}, format='json'), 'boost order')
        # Someone else's hidden listing is not found at all.
        self.assertEqual(self.client.get(f'/api/listings/{self.hidden.pk}/').status_code, 404)
        self.listing.refresh_from_db()
        self.assertEqual((self.listing.price, self.listing.status), (2800, Listing.Status.ACTIVE))

    def test_an_offer_cannot_use_another_farmers_listing(self):
        self.login(self.buyer)
        requirement = self.client.post('/api/requirements/', {
            'category': 'wheat', 'variety': 'Sharbati', 'quantity': 10, 'unit': 'quintal',
            'neededBy': str(timezone.localdate() + timedelta(days=10)), 'state': 'Maharashtra', 'district': 'Pune',
        }, format='json')
        self.assertEqual(requirement.status_code, 201, requirement.data)
        self.login(self.other_farmer)
        response = self.client.put(f'/api/requirements/{requirement.data["id"]}/offer/', {
            'price': 2000, 'quantity': 10, 'listingId': self.listing.pk,
        }, format='json')
        self.assertEqual(response.status_code, 400)

    # ---------- buyers cannot touch each other's things ----------

    def test_a_buyer_cannot_read_or_change_another_buyers_requirement_or_offers(self):
        self.login(self.buyer)
        made = self.client.post('/api/requirements/', {
            'category': 'wheat', 'variety': 'Sharbati', 'quantity': 10, 'unit': 'quintal',
            'neededBy': str(timezone.localdate() + timedelta(days=10)), 'state': 'Maharashtra', 'district': 'Pune',
        }, format='json')
        pk = made.data['id']
        self.login(self.farmer)
        offer = self.client.put(f'/api/requirements/{pk}/offer/', {'price': 2000, 'quantity': 10}, format='json')
        self.assertEqual(offer.status_code, 200, offer.data)
        offer_id = offer.data['myOffer']['id'] if offer.data.get('myOffer') else 1
        self.assertNotIn('9811100001', str(offer.content), 'a farmer sees their own offer, not numbers')

        self.login(self.other_buyer)
        change_credits(self.other_buyer.pk, 5, 'pack', pack='standard', amount_paid=0, test_mode=True)
        self.assertEqual(self.client.get(f'/api/requirements/{pk}/').status_code, 404)
        self.assertBlocked(self.client.patch(f'/api/requirements/{pk}/', {'note': 'mine now'}, format='json'), 'edit')
        self.assertBlocked(self.client.patch(f'/api/requirements/{pk}/', {'status': 'closed'}, format='json'), 'close')
        self.assertBlocked(self.client.post(f'/api/requirements/{pk}/offers/{offer_id}/unlock/'), 'unlock offer')

        # The buyer who posted it sees the offer, but not the farmer's number until they unlock it.
        self.login(self.buyer)
        response = self.client.get(f'/api/requirements/{pk}/')
        self.assertEqual(response.status_code, 200)
        self.assertNotIn('9811100001', response.content.decode())

    def test_payments_tickets_and_notifications_are_private(self):
        self.login(self.buyer)
        order_id = self.client.post('/api/payments/orders/', {'kind': 'pack', 'item': 'standard'}, format='json').data['checkout']['orderId']
        ticket = self.client.post('/api/support/tickets/', {'topic': 'account', 'subject': 'My credits', 'message': 'Where are my credits?'}, format='json')
        self.assertEqual(ticket.status_code, 201, ticket.data)
        note = Notification.objects.create(user=self.buyer, kind=Notification.Kind.OFFER, data={})

        self.login(self.other_buyer)
        self.assertEqual(self.client.get(f'/api/payments/orders/{order_id}/').status_code, 404)
        self.assertEqual(self.client.post(f'/api/payments/orders/{order_id}/cancel/', {'reason': 'x'}, format='json').status_code, 404)
        self.assertEqual(self.client.post('/api/payments/simulator/pay/', {'orderId': order_id, 'outcome': 'success'}, format='json').status_code, 404)
        self.assertBlocked(self.client.post('/api/payments/verify/', {'orderId': order_id, 'paymentId': 'pay_x', 'signature': 'x'}, format='json'), 'verify')
        self.assertNotIn(order_id, self.client.get('/api/payments/mine/').content.decode())
        tid = ticket.data['id']
        self.assertEqual(self.client.get(f'/api/support/tickets/{tid}/').status_code, 404)
        self.assertEqual(self.client.post(f'/api/support/tickets/{tid}/messages/', {'text': 'hello there'}, format='json').status_code, 404)
        self.assertEqual(self.client.post(f'/api/support/tickets/{tid}/close/').status_code, 404)
        self.assertBlocked(self.client.get(f'/api/notifications/{note.pk}/'), 'notification')
        self.assertBlocked(self.client.patch(f'/api/notifications/{note.pk}/', {'read': True}, format='json'), 'read')
        self.assertBlocked(self.client.delete(f'/api/notifications/{note.pk}/'), 'hide')
        note.refresh_from_db()
        self.assertEqual((note.read_at, note.hidden), (None, False))

    # ---------- each role stays in its lane ----------

    def test_roles_only_reach_their_own_endpoints(self):
        self.login(self.farmer)
        for path in ('/api/buyer/contacts/', '/api/buyer/interests/', '/api/buyer/recommendations/', '/api/requirements/mine/'):
            self.assertEqual(self.client.get(path).status_code, 403, path)
        self.assertEqual(self.client.post(f'/api/listings/{self.listing.pk}/unlock/').status_code, 403)
        self.login(self.buyer)
        for path in ('/api/listings/mine/', '/api/requirements/offers/', '/api/listings/price-hint/?category=wheat'):
            self.assertEqual(self.client.get(path).status_code, 403, path)
        self.assertEqual(self.client.post('/api/listings/', {}, format='multipart').status_code, 403)
        # Staff accounts are for the admin panel only.
        self.login(self.staff)
        for path in ('/api/payments/mine/', '/api/support/tickets/', '/api/buyer/saved/'):
            self.assertEqual(self.client.get(path).status_code, 403, path)

    def test_the_admin_api_is_staff_only_and_super_admin_actions_are_super_admin_only(self):
        urls = admin_urls()
        self.assertGreater(len(urls), 30)
        for path in urls:
            self.client.credentials()
            self.assertEqual(self.client.get(path).status_code, 401, path)
            for user in (self.farmer, self.buyer):
                self.login(user)
                self.assertEqual(self.client.get(path).status_code, 403, path)
                self.assertEqual(self.client.post(path, {}, format='json').status_code, 403, path)
        self.login(self.staff)
        for path, method in ((f'/api/admin/users/{self.farmer.pk}/block/', 'post'), (f'/api/admin/users/{self.buyer.pk}/credits/', 'post'),
                             ('/api/admin/staff/', 'post'), (f'/api/admin/staff/{self.staff.pk}/', 'patch'), ('/api/admin/payments/1/refund/', 'post')):
            self.assertEqual(getattr(self.client, method)(path, {}, format='json').status_code, 403, path)

    # ---------- no self-promotion ----------

    def test_profile_and_signup_cannot_change_role_phone_credits_or_rights(self):
        self.login(self.buyer)
        self.client.patch('/api/auth/me/', {
            'role': 'staff', 'phone': '+919899999999', 'contactCredits': 999, 'contact_credits': 999,
            'is_staff': True, 'is_superuser': True, 'isSuperuser': True, 'googleEmail': 'x@example.com',
        }, format='json')
        self.buyer.refresh_from_db()
        self.assertEqual((self.buyer.role, self.buyer.phone, self.buyer.contact_credits, self.buyer.is_staff, self.buyer.is_superuser),
                         ('buyer', '+919811100003', 0, False, False))

    def test_app_users_cannot_sign_in_to_the_admin_panel(self):
        self.farmer.set_password(STRONG)
        self.farmer.email = 'farmer@example.com'
        self.farmer.save()
        response = self.client.post('/api/auth/admin/login/', {'email': 'farmer@example.com', 'password': STRONG}, format='json')
        self.assertEqual(response.status_code, 401)

    def test_a_blocked_user_is_signed_out_everywhere(self):
        refresh = RefreshToken.for_user(self.buyer)
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {refresh.access_token}')
        self.assertEqual(self.client.get('/api/auth/me/').status_code, 200)
        self.buyer.is_active = False
        self.buyer.save()
        self.assertEqual(self.client.get('/api/auth/me/').status_code, 401)
        self.client.credentials()
        self.assertEqual(self.client.post('/api/auth/token/refresh/', {'refresh': str(refresh)}, format='json').status_code, 401)

    # ---------- phone numbers ----------

    def test_public_and_farmer_views_never_contain_a_phone_number_or_village(self):
        self.login(self.buyer)
        self.client.post('/api/requirements/', {
            'category': 'wheat', 'variety': 'Sharbati', 'quantity': 10, 'unit': 'quintal',
            'neededBy': str(timezone.localdate() + timedelta(days=10)), 'state': 'Maharashtra', 'district': 'Pune',
        }, format='json')
        pages = []
        for user in (None, self.buyer, self.other_farmer):
            if user is None:
                self.client.credentials()
            else:
                self.login(user)
            for path in ('/api/listings/', f'/api/listings/{self.listing.pk}/', '/api/listings/sponsored/', '/api/listings/suggest/?q=sha'):
                pages.append((path, self.client.get(path)))
        self.login(self.other_farmer)
        pages.append(('/api/requirements/', self.client.get('/api/requirements/')))
        for path, response in pages:
            text = response.content.decode()
            for number in ('9811100001', '9811100003'):
                self.assertNotIn(number, text, path)
            self.assertNotIn('Ahergaon', text, path)


class StaffLoginLockTests(APITestCase):
    def setUp(self):
        cache.clear()
        User.objects.create_user(phone='+919811100009', password=STRONG, role='staff', name='Staff', email='lock@example.com')

    def attempt(self, password, email='lock@example.com'):
        return self.client.post('/api/auth/admin/login/', {'email': email, 'password': password}, format='json')

    def test_five_wrong_passwords_lock_the_email_even_for_the_right_password(self):
        for _ in range(5):
            self.assertEqual(self.attempt('wrong-password').status_code, 401)
        locked = self.attempt(STRONG)
        self.assertEqual((locked.status_code, locked.data['code']), (429, 'login_locked'))
        self.assertEqual(self.attempt(STRONG, 'LOCK@example.com').status_code, 429)  # same email, other case
        cache.delete('admin-login-failures:lock@example.com')  # the lock ran out
        self.assertEqual(self.attempt(STRONG).status_code, 200)

    def test_a_right_password_resets_the_count(self):
        for _ in range(4):
            self.attempt('wrong-password')
        self.assertEqual(self.attempt(STRONG).status_code, 200)
        for _ in range(4):
            self.assertEqual(self.attempt('wrong-password').status_code, 401)
        self.assertEqual(self.attempt(STRONG).status_code, 200)


class LiveSiteCheckTests(APITestCase):
    def run_check(self, **changes):
        from unittest import mock

        from accounts import checks

        with self.settings(DEBUG=False, **changes), mock.patch.object(checks.sys, 'argv', ['manage.py', 'runserver']):
            return {problem.id for problem in checks.sign_in_settings(None)}

    def test_codes_in_responses_or_the_console_sender_are_caught_on_the_live_site(self):
        self.assertIn('accounts.E001', self.run_check(OTP_RETURN_CODE=True))
        self.assertIn('accounts.W001', self.run_check(OTP_RETURN_CODE=False, SMS_BACKEND='accounts.sms.ConsoleSmsBackend'))
        self.assertEqual(self.run_check(OTP_RETURN_CODE=False, SMS_BACKEND='accounts.sms.TwoFactorSmsBackend'), set())

    def test_tests_use_their_own_redis_database(self):
        from django.conf import settings

        self.assertTrue(settings.CACHES['default']['LOCATION'].split('?')[0].endswith('/15'))
