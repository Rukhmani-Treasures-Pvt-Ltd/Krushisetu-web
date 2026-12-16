"""One-time codes for sign-up and login, kept in the cache (Redis).

A code is stored only as an HMAC, lives OTP_TTL_SECONDS, and allows OTP_MAX_ATTEMPTS tries.
A number can get a new code once every OTP_RESEND_SECONDS and at most OTP_MAX_SENDS_PER_HOUR times an hour.
"""
import hashlib
import hmac
import secrets
import time

from django.conf import settings
from django.core.cache import cache

# 'google': the number added after signing in with Google (links an account, or starts a sign-up).
PURPOSES = ('signup', 'login', 'google')


class OtpError(Exception):
    """A code could not be sent or checked. `code` is the API error code; `extra` goes in the response."""

    def __init__(self, code, message, status=400, **extra):
        super().__init__(message)
        self.code = code
        self.message = message
        self.status = status
        self.extra = extra


def _code_key(phone, purpose):
    return f'otp:code:{purpose}:{phone}'


def _hash(phone, purpose, code):
    message = f'{purpose}:{phone}:{code}'.encode()
    return hmac.new(settings.SECRET_KEY.encode(), message, hashlib.sha256).hexdigest()


def send_code(phone, purpose):
    """Creates a new code for this number and purpose and returns it (the caller sends the SMS).

    Raises OtpError('otp_cooldown') when asked again too soon and OTP_SEND_LIMIT after too many sends.
    """
    assert purpose in PURPOSES
    resend = settings.OTP_RESEND_SECONDS
    # add() only succeeds when the key is missing, so two quick requests cannot both pass.
    if not cache.add(f'otp:cooldown:{phone}', time.time() + resend, resend):
        until = cache.get(f'otp:cooldown:{phone}') or time.time() + resend
        wait = max(1, round(until - time.time()))
        raise OtpError('otp_cooldown', f'Please wait {wait} seconds before asking for a new code.', status=429, retryAfter=wait)

    sends_key = f'otp:sends:{phone}'
    cache.add(sends_key, 0, 3600)
    if cache.incr(sends_key) > settings.OTP_MAX_SENDS_PER_HOUR:
        raise OtpError('otp_send_limit', 'Too many codes were sent to this number. Please try again in an hour.', status=429)

    code = ''.join(secrets.choice('0123456789') for _ in range(settings.OTP_LENGTH))
    ttl = settings.OTP_TTL_SECONDS
    cache.set_many({_code_key(phone, purpose): _hash(phone, purpose, code), _tries_key(phone, purpose): 0}, ttl)
    return code


def _tries_key(phone, purpose):
    return f'otp:tries:{purpose}:{phone}'


def _forget(phone, purpose):
    cache.delete_many([_code_key(phone, purpose), _tries_key(phone, purpose)])


def check_code(phone, purpose, code):
    """Returns None when the code is right (and uses it up); raises OtpError otherwise."""
    expired = OtpError('otp_expired', 'This code has expired. Please ask for a new one.')
    # Count the try first. incr() is atomic in Redis, so parallel guesses cannot exceed the limit.
    try:
        tries = cache.incr(_tries_key(phone, purpose))
    except ValueError:  # no code was sent, or it has expired
        raise expired from None
    stored = cache.get(_code_key(phone, purpose))
    if stored is None:
        _forget(phone, purpose)
        raise expired
    if tries > settings.OTP_MAX_ATTEMPTS:
        _forget(phone, purpose)
        raise OtpError('otp_too_many_attempts', 'Too many wrong codes. Please ask for a new one.', status=429)

    if hmac.compare_digest(stored, _hash(phone, purpose, code)):
        _forget(phone, purpose)
        return None

    attempts_left = settings.OTP_MAX_ATTEMPTS - tries
    if attempts_left <= 0:
        _forget(phone, purpose)
        raise OtpError('otp_too_many_attempts', 'Too many wrong codes. Please ask for a new one.', status=429)
    raise OtpError('otp_wrong', 'That code is not right. Please check and try again.', attemptsLeft=attempts_left)
