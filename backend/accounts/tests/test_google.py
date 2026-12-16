"""Sign in with Google (accounts/google.py and the google views).

Tokens are signed here with a throwaway RSA key made for the test run, the same way Google signs them.
"""
import base64
import hashlib
import json
import random
import time
from unittest import mock

from django.core import signing
from django.test import override_settings

from accounts import google as google_module
from accounts.models import User

from .test_auth_api import PHONE, SIGNUP_DETAILS, ApiTestCase

CLIENT_ID = 'test-client.apps.googleusercontent.com'
KID = 'test-key-1'
SMALL_PRIMES = [p for p in range(3, 2000, 2) if all(p % q for q in range(3, int(p ** 0.5) + 1, 2))]


def is_prime(n, rng):
    if any(n % p == 0 for p in SMALL_PRIMES):
        return n in SMALL_PRIMES
    d, r = n - 1, 0
    while d % 2 == 0:
        d, r = d // 2, r + 1
    for _ in range(24):
        x = pow(rng.randrange(2, n - 2), d, n)
        if x in (1, n - 1):
            continue
        for _ in range(r - 1):
            x = pow(x, 2, n)
            if x == n - 1:
                break
        else:
            return False
    return True


def make_key(seed):
    rng = random.Random(seed)

    def prime():
        while True:
            candidate = rng.getrandbits(1024) | (3 << 1022) | 1
            if is_prime(candidate, rng):
                return candidate

    e = 65537
    while True:
        p, q = prime(), prime()
        phi = (p - 1) * (q - 1)
        if p != q and phi % e:
            return p * q, e, pow(e, -1, phi)


N, E, D = make_key(2026)
OTHER_N, _, OTHER_D = make_key(7)


def b64(data):
    return base64.urlsafe_b64encode(data).rstrip(b'=').decode()


def sign(signing_input, n=N, d=D):
    size = (n.bit_length() + 7) // 8
    digest = google_module.SHA256_PREFIX + hashlib.sha256(signing_input).digest()
    block = b'\x00\x01' + b'\xff' * (size - len(digest) - 3) + b'\x00' + digest
    return pow(int.from_bytes(block, 'big'), d, n).to_bytes(size, 'big')


def id_token(sub='google-sub-1', email='Ramesh@Gmail.com', kid=KID, n=N, d=D, header=None, **claims):
    now = int(time.time())
    body = {'iss': 'https://accounts.google.com', 'aud': CLIENT_ID, 'sub': sub, 'email': email, 'email_verified': True,
            'name': 'Ramesh Patil', 'iat': now, 'exp': now + 3600, **claims}
    head = header or {'alg': 'RS256', 'kid': kid, 'typ': 'JWT'}
    signing_input = f'{b64(json.dumps(head).encode())}.{b64(json.dumps(body).encode())}'
    return f'{signing_input}.{b64(sign(signing_input.encode(), n, d))}'


@override_settings(GOOGLE_CLIENT_ID=CLIENT_ID)
class GoogleTestCase(ApiTestCase):
    def setUp(self):
        super().setUp()
        patcher = mock.patch.object(google_module, 'download_keys', return_value=({KID: (N, E)}, 3600))
        self.download = patcher.start()
        self.addCleanup(patcher.stop)

    def google(self, token=None, **claims):
        return self.post('google', {'credential': token or id_token(**claims)})

    def verify_google(self, google_token, phone=PHONE):
        code = self.code_for(phone, 'google')
        return self.post('otp-verify', {'phone': phone, 'purpose': 'google', 'code': code, 'googleToken': google_token})


class TokenCheckTests(GoogleTestCase):
    def test_a_valid_token_gives_its_claims_and_the_keys_are_cached(self):
        claims = google_module.verify_id_token(id_token())
        self.assertEqual((claims['sub'], claims['email']), ('google-sub-1', 'Ramesh@Gmail.com'))
        google_module.verify_id_token(id_token())
        self.assertEqual(self.download.call_count, 1)

    def test_bad_tokens_are_refused(self):
        now = int(time.time())
        cases = {
            'another key signed it': (id_token(n=OTHER_N, d=OTHER_D), 'google_invalid'),
            'another app': (id_token(aud='someone-else.apps.googleusercontent.com'), 'google_invalid'),
            'not from Google': (id_token(iss='https://evil.example'), 'google_invalid'),
            'expired': (id_token(exp=now - 3600, iat=now - 7200), 'google_expired'),
            'issued in the future': (id_token(iat=now + 3600), 'google_expired'),
            'email not verified': (id_token(email_verified=False), 'google_email_unverified'),
            'no algorithm check bypass': (id_token(header={'alg': 'none', 'kid': KID}), 'google_invalid'),
            'HS256 instead of RS256': (id_token(header={'alg': 'HS256', 'kid': KID}), 'google_invalid'),
            'unknown key': (id_token(kid='nope'), 'google_invalid'),
            'garbage': ('not.a.token', 'google_invalid'),
            'two parts': ('abc.def', 'google_invalid'),
        }
        for label, (token, code) in cases.items():
            with self.subTest(label), self.assertRaises(google_module.GoogleError) as caught:
                google_module.verify_id_token(token)
            self.assertEqual(caught.exception.code, code, label)

    def test_a_changed_claim_breaks_the_signature(self):
        header, payload, signature = id_token().split('.')
        claims = json.loads(base64.urlsafe_b64decode(payload + '=='))
        claims['sub'] = 'someone-else'
        forged = f'{header}.{b64(json.dumps(claims).encode())}.{signature}'
        with self.assertRaises(google_module.GoogleError):
            google_module.verify_id_token(forged)

    def test_new_google_keys_are_fetched_when_an_unknown_key_id_arrives(self):
        google_module.verify_id_token(id_token())
        self.download.return_value = ({KID: (N, E), 'key-2': (OTHER_N, E)}, 3600)
        google_module.verify_id_token(id_token(kid='key-2', n=OTHER_N, d=OTHER_D))
        self.assertEqual(self.download.call_count, 2)

    def test_google_down_and_not_configured(self):
        self.download.side_effect = OSError('offline')
        response = self.google()
        self.assertEqual((response.status_code, response.data['code']), (503, 'google_unavailable'))
        with self.settings(GOOGLE_CLIENT_ID=''):
            response = self.google()
        self.assertEqual((response.status_code, response.data['code']), (503, 'google_not_configured'))


class GoogleSignInTests(GoogleTestCase):
    def test_config_gives_the_client_id(self):
        self.assertEqual(self.client.get('/api/auth/config/').data, {'googleClientId': CLIENT_ID})
        with self.settings(GOOGLE_CLIENT_ID=''):
            self.assertEqual(self.client.get('/api/auth/config/').data, {'googleClientId': None})

    def test_new_person_verifies_a_number_once_then_signs_up_linked(self):
        first = self.google()
        self.assertEqual(first.status_code, 200, first.data)
        self.assertNotIn('access', first.data)
        self.assertEqual((first.data['email'], first.data['name']), ('ramesh@gmail.com', 'Ramesh Patil'))

        verified = self.verify_google(first.data['googleToken'])
        self.assertEqual(verified.status_code, 200, verified.data)
        self.assertEqual(verified.data['name'], 'Ramesh Patil')
        signup = self.post('signup', {'verificationToken': verified.data['verificationToken'], **SIGNUP_DETAILS})
        self.assertEqual(signup.status_code, 201, signup.data)
        self.assertEqual(signup.data['user']['googleEmail'], 'ramesh@gmail.com')
        user = User.objects.get(phone=PHONE)
        self.assertEqual((user.google_id, user.google_email), ('google-sub-1', 'ramesh@gmail.com'))

        again = self.google()  # next time: straight in, no SMS
        self.assertEqual(again.status_code, 200)
        self.assertTrue(again.data['access'])
        self.assertEqual(again.data['user']['phone'], PHONE)

    def test_existing_account_is_linked_after_its_number_is_verified(self):
        user = self.make_user()
        google_token = self.google().data['googleToken']
        response = self.verify_google(google_token)
        self.assertEqual(response.status_code, 200, response.data)
        self.assertTrue(response.data['access'])
        self.assertEqual(response.data['user']['id'], user.pk)
        user.refresh_from_db()
        self.assertEqual(user.google_id, 'google-sub-1')
        self.assertEqual(self.google(email='new@gmail.com').data['user']['googleEmail'], 'new@gmail.com')  # follows Google

    def test_blocked_and_staff_accounts(self):
        blocked = self.make_user(google_id='google-sub-1', google_email='a@gmail.com')
        blocked.is_active = False
        blocked.save()
        response = self.google()
        self.assertEqual((response.status_code, response.data['code']), (403, 'account_inactive'))

        staff = User.objects.create_user(phone='+919876500099', role='staff', name='Staff', email='staff@example.com', google_id='google-sub-2')
        response = self.google(sub='google-sub-2')
        self.assertEqual((response.status_code, response.data['code']), (403, 'google_staff'))
        google_token = self.google(sub='google-sub-3').data['googleToken']
        response = self.send(staff.phone, 'google')
        self.assertEqual((response.status_code, response.data['code']), (409, 'phone_registered'))
        self.assertTrue(google_token)

    def test_the_google_step_must_be_recent_and_genuine(self):
        code = self.code_for(PHONE, 'google')
        for google_token in ['', 'forged', signing.dumps({'sub': 'x', 'email': 'x@gmail.com', 'name': ''}, salt='other')]:
            response = self.post('otp-verify', {'phone': PHONE, 'purpose': 'google', 'code': code, 'googleToken': google_token})
            self.assertEqual(response.data['code'], 'google_expired')
        google_token = self.google().data['googleToken']
        response = self.post('otp-verify', {'phone': PHONE, 'purpose': 'google', 'code': code, 'googleToken': google_token})
        self.assertEqual(response.status_code, 200, response.data)  # the code was not used up by the refusals

    def test_one_google_account_links_to_one_krushisetu_account(self):
        self.make_user(google_id='google-sub-1', google_email='a@gmail.com')
        token = signing.dumps({'sub': 'google-sub-1', 'email': 'a@gmail.com', 'name': ''}, salt='accounts.google')
        response = self.verify_google(token, phone='+919876500001')
        self.assertEqual((response.status_code, response.data['code']), (409, 'google_linked'))


class MeGoogleTests(GoogleTestCase):
    def test_link_and_unlink_from_the_profile(self):
        user = self.make_user()
        self.client.force_authenticate(user)
        response = self.client.post('/api/auth/me/google/', {'credential': id_token()}, format='json')
        self.assertEqual((response.status_code, response.data['googleEmail']), (200, 'ramesh@gmail.com'))
        other = self.make_user(phone='+919876500001')
        self.client.force_authenticate(other)
        response = self.client.post('/api/auth/me/google/', {'credential': id_token()}, format='json')
        self.assertEqual((response.status_code, response.data['code']), (409, 'google_linked'))

        self.client.force_authenticate(user)
        response = self.client.delete('/api/auth/me/google/')
        self.assertIsNone(response.data['googleEmail'])
        user.refresh_from_db()
        self.assertEqual(user.google_id, '')
        self.client.force_authenticate(None)
        self.assertNotIn('access', self.google().data)  # no longer signs in

    def test_needs_a_signed_in_farmer_or_buyer(self):
        self.assertEqual(self.client.post('/api/auth/me/google/', {'credential': id_token()}, format='json').status_code, 401)
