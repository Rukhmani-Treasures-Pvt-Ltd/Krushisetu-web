"""Sending text messages. The backend is chosen with the SMS_BACKEND setting.

Only the console backend exists for now. A real provider (MSG91, Fast2SMS, Twilio...) is a class
with the same send(phone, text) method; Indian SMS also needs DLT-registered templates.
"""
import sys

from django.conf import settings
from django.utils.module_loading import import_string


class ConsoleSmsBackend:
    """Prints the message in the runserver terminal instead of sending it (development only)."""

    def send(self, phone, text):
        sys.stdout.write(f'\n[SMS to {phone}] {text}\n\n')
        sys.stdout.flush()


class SilentSmsBackend:
    """Drops every message (used by the tests)."""

    def send(self, phone, text):
        pass


def send_sms(phone, text):
    backend = import_string(settings.SMS_BACKEND)()
    backend.send(phone, text)


def send_otp_sms(phone, code):
    minutes = settings.OTP_TTL_SECONDS // 60
    send_sms(phone, f'{code} is your KrushiSetu verification code. It is valid for {minutes} minutes. Do not share it with anyone.')
