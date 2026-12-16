"""Request and response shapes. JSON keys are camelCase, like the React app."""
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers

from .models import User
from .otp import PURPOSES
from .validators import STATE_CHOICES, normalize_phone


class PhoneField(serializers.CharField):
    """Accepts any common way of writing an Indian mobile number; gives back +91XXXXXXXXXX."""

    def to_internal_value(self, data):
        try:
            return normalize_phone(super().to_internal_value(data))
        except DjangoValidationError as error:
            raise serializers.ValidationError(error.messages[0], code='invalid_phone') from None


class TrimmedChar(serializers.CharField):
    def __init__(self, **kwargs):
        kwargs.setdefault('trim_whitespace', True)
        super().__init__(**kwargs)


class OtpSendSerializer(serializers.Serializer):
    phone = PhoneField()
    purpose = serializers.ChoiceField(choices=PURPOSES)


class OtpVerifySerializer(OtpSendSerializer):
    code = serializers.RegexField(r'^\d{6}$', error_messages={'invalid': 'Enter the 6-digit code.'})
    # purpose "google": the googleToken from /google/ (proof of the Google account).
    googleToken = serializers.CharField(required=False, allow_blank=True)


class GoogleCredentialSerializer(serializers.Serializer):
    # The ID token Google's button gives the website.
    credential = serializers.CharField(max_length=4096)


class UserSerializer(serializers.ModelSerializer):
    """The signed-in user, as the React app's `account` object."""

    createdAt = serializers.DateTimeField(source='date_joined', read_only=True)
    photo = serializers.SerializerMethodField()
    contactCredits = serializers.IntegerField(source='contact_credits', read_only=True)
    # The linked Google account's email, or null (Sign in with Google).
    googleEmail = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            'id', 'phone', 'role', 'name', 'location', 'state', 'district', 'taluka', 'village', 'language',
            'photo', 'contactCredits', 'googleEmail', 'createdAt',
        ]
        read_only_fields = fields

    def get_googleEmail(self, user):
        return user.google_email or None

    def get_photo(self, user):
        if not user.photo:
            return None
        request = self.context.get('request')
        return request.build_absolute_uri(user.photo.url) if request else user.photo.url


class StaffSerializer(serializers.ModelSerializer):
    """The signed-in staff member, for the admin panel."""

    isSuperuser = serializers.BooleanField(source='is_superuser', read_only=True)
    lastLogin = serializers.DateTimeField(source='last_login', read_only=True)

    class Meta:
        model = User
        fields = ['id', 'name', 'email', 'phone', 'role', 'isSuperuser', 'lastLogin']
        read_only_fields = fields


class ProfileFieldsMixin(serializers.Serializer):
    name = TrimmedChar(min_length=2, max_length=80)
    location = TrimmedChar(max_length=120, required=False, allow_blank=True)
    state = serializers.ChoiceField(choices=STATE_CHOICES)
    district = TrimmedChar(min_length=2, max_length=60)
    taluka = TrimmedChar(max_length=60, required=False, allow_blank=True)
    village = TrimmedChar(max_length=60, required=False, allow_blank=True)
    language = serializers.ChoiceField(choices=User.Language.choices, required=False)


class SignupSerializer(ProfileFieldsMixin):
    verificationToken = serializers.CharField()
    role = serializers.ChoiceField(choices=[User.Role.FARMER, User.Role.BUYER])


class MeUpdateSerializer(ProfileFieldsMixin, serializers.ModelSerializer):
    """What a farmer or buyer may change on their own profile (not phone or role)."""

    class Meta:
        model = User
        fields = ['name', 'location', 'state', 'district', 'taluka', 'village', 'language']


class AdminLoginSerializer(serializers.Serializer):
    email = serializers.EmailField()
    password = serializers.CharField(trim_whitespace=False)
