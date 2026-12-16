from django.contrib.auth.base_user import AbstractBaseUser
from django.contrib.auth.models import PermissionsMixin
from django.db import models
from django.db.models.functions import Lower
from django.utils import timezone

from .managers import UserManager
from .validators import STATE_CHOICES, validate_phone


def profile_photo_path(user, filename):
    return f'profiles/{user.pk}/{filename}'


class User(AbstractBaseUser, PermissionsMixin):
    """Everyone who signs in: farmers and buyers (mobile number + OTP) and staff
    (email + password for the admin panel). The mobile number is the login id."""

    class Role(models.TextChoices):
        FARMER = 'farmer', 'Farmer'
        BUYER = 'buyer', 'Buyer'
        STAFF = 'staff', 'Staff'

    class Language(models.TextChoices):
        ENGLISH = 'en', 'English'
        HINDI = 'hi', 'हिंदी'
        MARATHI = 'mr', 'मराठी'

    phone = models.CharField('mobile number', max_length=13, unique=True, validators=[validate_phone], help_text='+91 followed by 10 digits.')
    role = models.CharField(max_length=10, choices=Role.choices)
    name = models.CharField(max_length=80)
    email = models.EmailField(blank=True, help_text='Staff sign in to the admin panel with this.')

    # Where the user is, as typed on the sign-up form.
    location = models.CharField(max_length=120, blank=True, help_text='Free text, e.g. "Nashik, Maharashtra".')
    state = models.CharField(max_length=60, choices=STATE_CHOICES, blank=True)
    district = models.CharField(max_length=60, blank=True)
    taluka = models.CharField(max_length=60, blank=True)
    village = models.CharField(max_length=60, blank=True)

    language = models.CharField(max_length=2, choices=Language.choices, default=Language.ENGLISH)
    photo = models.ImageField(upload_to=profile_photo_path, blank=True)
    # Buyers: how many more farmer numbers they can unlock. Changed only with a CreditEntry (buyers app).
    contact_credits = models.PositiveIntegerField(default=0, editable=False)
    # Buyers: use their searches, opens, saves and unlocks to learn which crops they want (Algorithm 5).
    # Turning it off also deletes what was learned (buyers.interests.clear).
    personalise = models.BooleanField(default=True, help_text='Buyers: learn crop interests from activity.')
    # Sign in with Google (accounts/google.py): Google's id for the linked account and its email.
    # Linked after the mobile number is verified once; empty when no Google account is linked.
    google_id = models.CharField('Google account id', max_length=255, blank=True, editable=False)
    google_email = models.EmailField('Google email', blank=True, editable=False)

    is_active = models.BooleanField(default=True, help_text='Inactive users cannot sign in.')
    # Set when staff block a farmer or buyer from the admin panel (is_active is then False).
    block_reason = models.CharField(max_length=200, blank=True)
    is_staff = models.BooleanField('Django admin access', default=False)
    date_joined = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField(auto_now=True)

    objects = UserManager()

    USERNAME_FIELD = 'phone'
    EMAIL_FIELD = 'email'
    REQUIRED_FIELDS = ['name', 'email']

    class Meta:
        ordering = ['-date_joined']
        constraints = [
            models.UniqueConstraint(Lower('email'), condition=~models.Q(email=''), name='unique_email_when_set'),
            models.UniqueConstraint(fields=['google_id'], condition=~models.Q(google_id=''), name='unique_google_id_when_set'),
        ]

    def __str__(self):
        return f'{self.name} ({self.phone})'
