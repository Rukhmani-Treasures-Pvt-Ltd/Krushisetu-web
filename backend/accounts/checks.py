"""Startup checks for sign-in settings that would be unsafe or broken on the live site (DEBUG off)."""
import sys

from django.conf import settings
from django.core.checks import Error, Warning, register


@register()
def sign_in_settings(app_configs, **kwargs):
    # `manage.py test` turns DEBUG off by itself, with the development .env still loaded.
    if settings.DEBUG or sys.argv[1:2] == ['test']:
        return []
    problems = []
    if settings.OTP_RETURN_CODE:
        problems.append(Error(
            'OTP_RETURN_CODE is on with DEBUG off: the API sends the login code back, so anyone could sign in to any account.',
            hint='Remove OTP_RETURN_CODE from .env (it is for development only).', id='accounts.E001',
        ))
    if settings.SMS_BACKEND.endswith('ConsoleSmsBackend'):
        problems.append(Warning(
            'SMS_BACKEND is the console sender with DEBUG off: login codes are only written to the server log, nobody receives them.',
            hint='Set SMS_BACKEND to the real SMS provider before going live (accounts/sms.py).', id='accounts.W001',
        ))
    return problems
