"""Sign in with Google: checks the ID token that Google's button gives the website.

The browser gets a signed ID token (a JWT) from Google and sends it to /api/auth/google/. It is
trusted only after these checks (https://developers.google.com/identity/gsi/web/guides/verify-google-id-token):
- the RS256 signature matches one of Google's public keys (fetched from GOOGLE_CERTS_URL and cached
  as long as Google allows);
- `aud` is our GOOGLE_CLIENT_ID and `iss` is Google;
- it has not expired, and Google has verified the email address.

The signature check uses only the standard library: the expected PKCS #1 v1.5 block is built in full
and compared with the decrypted signature, so nothing in the signature is parsed.
"""
import base64
import hashlib
import hmac
import json
import re
import time
import urllib.request

from django.conf import settings
from django.core.cache import cache

GOOGLE_CERTS_URL = 'https://www.googleapis.com/oauth2/v3/certs'
ISSUERS = ('accounts.google.com', 'https://accounts.google.com')
CACHE_KEY = 'google:certs'
LEEWAY = 60  # seconds of clock difference allowed
# DER prefix of a SHA-256 DigestInfo (RFC 8017, section 9.2, note 1).
SHA256_PREFIX = bytes.fromhex('3031300d060960864801650304020105000420')


class GoogleError(Exception):
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code
        self.message = message


def invalid():
    return GoogleError('google_invalid', 'Google sign-in failed. Please try again.')


def b64decode(part):
    return base64.urlsafe_b64decode(part + '=' * (-len(part) % 4))


def to_int(part):
    return int.from_bytes(b64decode(part), 'big')


def download_keys():
    """Google's current public keys as {kid: (n, e)}, and how many seconds they may be cached."""
    with urllib.request.urlopen(GOOGLE_CERTS_URL, timeout=10) as response:
        body = json.load(response)
        match = re.search(r'max-age=(\d+)', response.headers.get('Cache-Control', ''))
    keys = {key['kid']: (to_int(key['n']), to_int(key['e'])) for key in body['keys'] if key.get('kty') == 'RSA'}
    return keys, int(match.group(1)) if match else 3600


def public_key(kid):
    keys = cache.get(CACHE_KEY)
    if keys is None or kid not in keys:  # Google rotates its keys; fetch again for a new kid
        try:
            keys, max_age = download_keys()
        except (OSError, ValueError, KeyError) as problem:
            raise GoogleError('google_unavailable', 'Google sign-in is not reachable right now. Please try again.') from problem
        cache.set(CACHE_KEY, keys, max(60, max_age))
    if kid not in keys:
        raise invalid()
    return keys[kid]


def signature_matches(signing_input, signature, n, e):
    """RSASSA-PKCS1-v1_5 with SHA-256 (RFC 8017, section 8.2.2)."""
    size = (n.bit_length() + 7) // 8
    if len(signature) != size or n.bit_length() < 2048:
        return False
    value = int.from_bytes(signature, 'big')
    if value >= n:
        return False
    block = pow(value, e, n).to_bytes(size, 'big')
    digest = SHA256_PREFIX + hashlib.sha256(signing_input).digest()
    expected = b'\x00\x01' + b'\xff' * (size - len(digest) - 3) + b'\x00' + digest
    return hmac.compare_digest(block, expected)


def verify_id_token(token):
    """The token's claims ({sub, email, name, picture...}) if it is a valid Google ID token for us; else GoogleError."""
    client_id = settings.GOOGLE_CLIENT_ID
    if not client_id:
        raise GoogleError('google_not_configured', 'Google sign-in is not set up yet.')
    try:
        header_part, payload_part, signature_part = token.split('.')
        header = json.loads(b64decode(header_part))
        claims = json.loads(b64decode(payload_part))
        signature = b64decode(signature_part)
    except (ValueError, AttributeError, TypeError):
        raise invalid() from None
    if not isinstance(header, dict) or not isinstance(claims, dict) or header.get('alg') != 'RS256' or not header.get('kid'):
        raise invalid()
    n, e = public_key(header['kid'])
    if not signature_matches(f'{header_part}.{payload_part}'.encode(), signature, n, e):
        raise invalid()

    now = time.time()
    audience = claims.get('aud')
    if (audience if isinstance(audience, list) else [audience]) != [client_id] or claims.get('iss') not in ISSUERS:
        raise invalid()
    try:
        expires, issued = float(claims['exp']), float(claims.get('iat', 0))
    except (KeyError, TypeError, ValueError):
        raise invalid() from None
    if expires < now - LEEWAY or issued > now + LEEWAY:
        raise GoogleError('google_expired', 'Google sign-in took too long. Please try again.')
    if not claims.get('sub') or not claims.get('email') or claims.get('email_verified') not in (True, 'true'):
        raise GoogleError('google_email_unverified', 'This Google account has no verified email address.')
    return claims
