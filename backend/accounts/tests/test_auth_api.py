from django.core.cache import cache
from django.test import TestCase, override_settings
from django.urls import reverse
from rest_framework.test import APIClient

from accounts.models import User

PHONE = '+919876543210'

SIGNUP_DETAILS = {
    'role': 'farmer',
    'name': '  Ramesh Patil ',
    'location': 'Lasalgaon, Nashik',
    'state': 'Maharashtra',
    'district': 'Nashik',
    'taluka': 'Niphad',
    'village': 'Lasalgaon',
    'language': 'mr',
}


@override_settings(
    CACHES={'default': {'BACKEND': 'django.core.cache.backends.locmem.LocMemCache'}},
    SMS_BACKEND='accounts.sms.SilentSmsBackend',
    OTP_RETURN_CODE=True,
)
class ApiTestCase(TestCase):
    def setUp(self):
        cache.clear()
        self.client = APIClient()

    def post(self, name, data, **extra):
        return self.client.post(reverse(f'accounts:{name}'), data, format='json', **extra)

    def send(self, phone=PHONE, purpose='signup'):
        return self.post('otp-send', {'phone': phone, 'purpose': purpose})

    def verify(self, code, phone=PHONE, purpose='signup'):
        return self.post('otp-verify', {'phone': phone, 'purpose': purpose, 'code': code})

    def code_for(self, phone=PHONE, purpose='signup'):
        response = self.send(phone, purpose)
        self.assertEqual(response.status_code, 200, response.data)
        return response.data['demoCode']

    def sign_up(self, phone=PHONE, **details):
        token = self.verify(self.code_for(phone), phone).data['verificationToken']
        return self.post('signup', {'verificationToken': token, **SIGNUP_DETAILS, **details})

    def make_user(self, phone=PHONE, role='farmer', **fields):
        return User.objects.create_user(phone=phone, role=role, name='Test User', state='Maharashtra', district='Pune', **fields)

    def auth(self, access):
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {access}')


class SignupTests(ApiTestCase):
    def test_full_signup_creates_account_and_signs_in(self):
        code = self.code_for('98765 43210')  # any common way of typing the number
        verified = self.verify(code)
        self.assertEqual(verified.status_code, 200)
        response = self.post('signup', {'verificationToken': verified.data['verificationToken'], **SIGNUP_DETAILS})

        self.assertEqual(response.status_code, 201, response.data)
        self.assertTrue(response.data['access'] and response.data['refresh'])
        user = response.data['user']
        self.assertEqual(user['phone'], PHONE)
        self.assertEqual(user['name'], 'Ramesh Patil')  # trimmed
        self.assertEqual(user['role'], 'farmer')
        self.assertEqual(user['language'], 'mr')
        self.assertIn('createdAt', user)

        saved = User.objects.get(phone=PHONE)
        self.assertFalse(saved.has_usable_password())
        self.assertIsNotNone(saved.last_login)

    def test_send_refuses_a_registered_number(self):
        self.make_user()
        response = self.send()
        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.data['code'], 'phone_registered')

    def test_invalid_phone(self):
        for phone in ['12345', '5876543210', '98765432101', 'abc']:
            response = self.send(phone)
            self.assertEqual(response.status_code, 400, phone)
            self.assertIn('phone', response.data)

    def test_bad_or_expired_verification_token(self):
        response = self.post('signup', {'verificationToken': 'forged', **SIGNUP_DETAILS})
        self.assertEqual(response.data['code'], 'verification_expired')

        token = self.verify(self.code_for()).data['verificationToken']
        with self.settings(SIGNUP_TOKEN_MAX_AGE=-1):
            response = self.post('signup', {'verificationToken': token, **SIGNUP_DETAILS})
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.data['code'], 'verification_expired')

    def test_token_cannot_create_a_second_account(self):
        token = self.verify(self.code_for()).data['verificationToken']
        self.assertEqual(self.post('signup', {'verificationToken': token, **SIGNUP_DETAILS}).status_code, 201)
        again = self.post('signup', {'verificationToken': token, **SIGNUP_DETAILS})
        self.assertEqual(again.status_code, 409)
        self.assertEqual(User.objects.count(), 1)

    def test_form_is_validated(self):
        response = self.sign_up(role='staff', state='Atlantis', name='R', district='')
        self.assertEqual(response.status_code, 400)
        self.assertEqual(set(response.data), {'role', 'state', 'name', 'district'})
        self.assertFalse(User.objects.exists())

    def test_optional_fields_can_be_left_out(self):
        response = self.sign_up(location='', taluka='', village='')
        self.assertEqual(response.status_code, 201, response.data)


class LoginTests(ApiTestCase):
    def test_login_signs_in_and_me_returns_the_user(self):
        self.make_user()
        response = self.verify(self.code_for(purpose='login'), purpose='login')
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data['user']['phone'], PHONE)

        self.auth(response.data['access'])
        me = self.client.get(reverse('accounts:me'))
        self.assertEqual(me.status_code, 200)
        self.assertEqual(me.data['name'], 'Test User')
        self.assertIsNotNone(User.objects.get(phone=PHONE).last_login)

    def test_unknown_number(self):
        response = self.send(purpose='login')
        self.assertEqual(response.status_code, 404)
        self.assertEqual(response.data['code'], 'account_not_found')

    def test_inactive_account(self):
        self.make_user(is_active=False)
        response = self.send(purpose='login')
        self.assertEqual(response.status_code, 403)
        self.assertEqual(response.data['code'], 'account_inactive')

    def test_account_blocked_while_code_was_pending(self):
        user = self.make_user()
        code = self.code_for(purpose='login')
        User.objects.filter(pk=user.pk).update(is_active=False)
        self.assertEqual(self.verify(code, purpose='login').data['code'], 'account_inactive')

    def test_staff_cannot_use_otp_login(self):
        User.objects.create_superuser(phone=PHONE, name='Admin', email='admin@krushisetu.in', password='a-long-password')
        self.assertEqual(self.send(purpose='login').status_code, 404)


class OtpRuleTests(ApiTestCase):
    def test_wrong_codes_then_locked(self):
        code = self.code_for()
        wrong = '000000' if code != '000000' else '111111'
        first = self.verify(wrong)
        self.assertEqual(first.status_code, 400)
        self.assertEqual(first.data['code'], 'otp_wrong')
        self.assertEqual(first.data['attemptsLeft'], 4)
        for _ in range(3):
            self.verify(wrong)
        last = self.verify(wrong)
        self.assertEqual(last.status_code, 429)
        self.assertEqual(last.data['code'], 'otp_too_many_attempts')
        # The right code no longer works: a new one must be requested.
        self.assertEqual(self.verify(code).data['code'], 'otp_expired')

    def test_code_is_single_use(self):
        code = self.code_for()
        self.assertEqual(self.verify(code).status_code, 200)
        self.assertEqual(self.verify(code).data['code'], 'otp_expired')

    def test_no_code_sent(self):
        response = self.verify('123456')
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.data['code'], 'otp_expired')

    def test_code_is_bound_to_its_purpose(self):
        self.make_user()
        code = self.code_for(purpose='login')
        self.assertEqual(self.verify(code, purpose='signup').data['code'], 'otp_expired')

    def test_resend_cooldown(self):
        self.code_for()
        response = self.send()
        self.assertEqual(response.status_code, 429)
        self.assertEqual(response.data['code'], 'otp_cooldown')
        self.assertTrue(1 <= response.data['retryAfter'] <= 30)

    def test_hourly_send_limit(self):
        for _ in range(5):
            self.code_for()
            cache.delete(f'otp:cooldown:{PHONE}')  # skip the 30-second wait
        response = self.send()
        self.assertEqual(response.status_code, 429)
        self.assertEqual(response.data['code'], 'otp_send_limit')

    def test_code_is_stored_hashed(self):
        code = self.code_for()
        self.assertNotEqual(cache.get(f'otp:code:signup:{PHONE}'), code)

    def test_code_is_hidden_when_not_in_demo_mode(self):
        with self.settings(OTP_RETURN_CODE=False):
            response = self.send()
        self.assertEqual(response.status_code, 200)
        self.assertNotIn('demoCode', response.data)

    def test_bad_code_format(self):
        self.code_for()
        response = self.verify('12ab')
        self.assertEqual(response.status_code, 400)
        self.assertIn('code', response.data)


class TokenTests(ApiTestCase):
    def setUp(self):
        super().setUp()
        self.tokens = self.sign_up().data

    def test_refresh_rotates_the_token(self):
        response = self.post('token-refresh', {'refresh': self.tokens['refresh']})
        self.assertEqual(response.status_code, 200)
        self.assertNotEqual(response.data['refresh'], self.tokens['refresh'])
        # The old refresh token was blacklisted when it was used.
        self.assertEqual(self.post('token-refresh', {'refresh': self.tokens['refresh']}).status_code, 401)

    def test_logout_blocks_the_refresh_token(self):
        self.assertEqual(self.post('logout', {'refresh': self.tokens['refresh']}).status_code, 200)
        self.assertEqual(self.post('token-refresh', {'refresh': self.tokens['refresh']}).status_code, 401)

    def test_me_needs_a_token(self):
        self.assertEqual(self.client.get(reverse('accounts:me')).status_code, 401)
        self.auth('not-a-token')
        self.assertEqual(self.client.get(reverse('accounts:me')).status_code, 401)

    def test_profile_update(self):
        self.auth(self.tokens['access'])
        url = reverse('accounts:me')
        response = self.client.patch(url, {'name': 'Ramesh B. Patil', 'language': 'hi', 'phone': '+919999999999', 'role': 'buyer'}, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data['name'], 'Ramesh B. Patil')
        self.assertEqual(response.data['language'], 'hi')
        # Phone and role cannot be changed here.
        self.assertEqual(response.data['phone'], PHONE)
        self.assertEqual(response.data['role'], 'farmer')

        bad = self.client.patch(url, {'state': 'Atlantis'}, format='json')
        self.assertEqual(bad.status_code, 400)
        self.assertIn('state', bad.data)


class AdminLoginTests(ApiTestCase):
    def setUp(self):
        super().setUp()
        User.objects.create_superuser(phone='9822000000', name='Pranav', email='Pranav@KrushiSetu.in', password='a-long-password')

    def test_staff_login(self):
        response = self.post('admin-login', {'email': 'pranav@krushisetu.in', 'password': 'a-long-password'})
        self.assertEqual(response.status_code, 200, response.data)
        user = response.data['user']
        self.assertEqual(user['role'], 'staff')
        self.assertEqual(user['name'], 'Pranav')
        self.assertEqual(user['email'], 'pranav@krushisetu.in')
        self.assertTrue(user['isSuperuser'])

        self.auth(response.data['access'])
        me = self.client.get(reverse('accounts:admin-me'))
        self.assertEqual(me.status_code, 200)
        self.assertEqual(me.data['email'], 'pranav@krushisetu.in')

    def test_admin_me_is_for_staff_only(self):
        self.assertEqual(self.client.get(reverse('accounts:admin-me')).status_code, 401)
        farmer = self.sign_up(phone='+919876500000').data
        self.auth(farmer['access'])
        self.assertEqual(self.client.get(reverse('accounts:admin-me')).status_code, 403)

    def test_wrong_password_or_unknown_email(self):
        for email, password in [('pranav@krushisetu.in', 'wrong'), ('nobody@krushisetu.in', 'a-long-password')]:
            response = self.post('admin-login', {'email': email, 'password': password})
            self.assertEqual(response.status_code, 401)
            self.assertEqual(response.data['code'], 'invalid_credentials')

    def test_farmer_cannot_use_admin_login(self):
        self.make_user(email='farmer@example.com')
        response = self.post('admin-login', {'email': 'farmer@example.com', 'password': ''})
        self.assertEqual(response.status_code, 400)  # password is required
        response = self.post('admin-login', {'email': 'farmer@example.com', 'password': 'anything'})
        self.assertEqual(response.status_code, 401)
