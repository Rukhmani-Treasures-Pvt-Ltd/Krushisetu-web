from django.core.exceptions import ValidationError
from django.test import TestCase

from accounts.models import User
from accounts.validators import normalize_phone


class PhoneTests(TestCase):
    def test_accepted_forms(self):
        for value in ['9876543210', '98765 43210', '+91 98765-43210', '919876543210', '09876543210', '(987) 654-3210']:
            self.assertEqual(normalize_phone(value), '+919876543210', value)

    def test_rejected_forms(self):
        for value in ['', None, '12345', '5876543210', '+14155550100', '98765432100', 'phone']:
            with self.assertRaises(ValidationError, msg=value):
                normalize_phone(value)


class UserManagerTests(TestCase):
    def test_farmer_has_no_password(self):
        user = User.objects.create_user(phone='98765 43210', role='farmer', name='Ramesh', state='Maharashtra', district='Nashik')
        self.assertEqual(user.phone, '+919876543210')
        self.assertFalse(user.has_usable_password())
        self.assertFalse(user.is_staff)

    def test_superuser_is_staff_with_email_and_password(self):
        user = User.objects.create_superuser(phone='9822000000', name='Admin', email='Admin@KrushiSetu.in', password='a-long-password')
        self.assertEqual(user.role, User.Role.STAFF)
        self.assertTrue(user.is_staff and user.is_superuser)
        self.assertEqual(user.email, 'admin@krushisetu.in')
        with self.assertRaises(ValueError):
            User.objects.create_superuser(phone='9822000001', name='No email', email='', password='a-long-password')
        with self.assertRaises(ValueError):
            User.objects.create_superuser(phone='9822000002', name='No password', email='x@krushisetu.in')

    def test_email_is_unique_ignoring_case(self):
        User.objects.create_superuser(phone='9822000000', name='A', email='staff@krushisetu.in', password='a-long-password')
        with self.assertRaises(ValidationError):
            User.objects.create_superuser(phone='9822000001', name='B', email='STAFF@krushisetu.in', password='a-long-password')

    def test_many_users_without_email(self):
        for phone in ['9876543210', '9876543211']:
            User.objects.create_user(phone=phone, role='buyer', name='Buyer', state='Maharashtra', district='Pune')
        self.assertEqual(User.objects.filter(email='').count(), 2)

    def test_role_and_state_are_checked(self):
        with self.assertRaises(ValidationError):
            User.objects.create_user(phone='9876543210', role='admin', name='X', state='Maharashtra', district='Pune')
        with self.assertRaises(ValidationError):
            User.objects.create_user(phone='9876543210', role='farmer', name='X', state='Atlantis', district='Pune')
