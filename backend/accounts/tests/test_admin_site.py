from django.test import TestCase

from accounts.models import User


class AdminSiteLoginTests(TestCase):
    """The Django admin login accepts the staff email or the mobile number."""

    def setUp(self):
        User.objects.create_superuser(phone='9822000000', name='Admin', email='pranav.admin@krushisetu.in', password='a-long-password')

    def login(self, username, password='a-long-password'):
        return self.client.post('/admin/login/?next=/admin/', {'username': username, 'password': password})

    def test_form_is_labelled_and_sized_for_email(self):
        page = self.client.get('/admin/login/')
        self.assertContains(page, 'Email or mobile number')
        self.assertContains(page, 'maxlength="254"')

    def test_login_with_email(self):
        self.assertRedirects(self.login('Pranav.Admin@krushisetu.in'), '/admin/', fetch_redirect_response=False)

    def test_login_with_mobile_number(self):
        self.assertRedirects(self.login('98220 00000'), '/admin/', fetch_redirect_response=False)

    def test_wrong_password(self):
        response = self.login('pranav.admin@krushisetu.in', 'wrong')
        self.assertContains(response, 'Please enter the correct email (or mobile number) and password')

    def test_farmer_cannot_open_admin(self):
        User.objects.create_user(phone='9876543210', role='farmer', name='Farmer', state='Maharashtra', district='Pune')
        self.assertEqual(self.login('9876543210', '').status_code, 200)  # stays on the login page
