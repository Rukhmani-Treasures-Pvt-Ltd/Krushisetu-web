"""Sign-up and login API.

Farmers and buyers:  otp/send -> otp/verify -> (signup) -> tokens.
With Google:         google -> tokens if the Google account is linked; otherwise the mobile number is
                     verified once (otp/send + otp/verify with purpose "google"), which links the
                     account with that number, or starts a sign-up.
Staff (admin panel): admin/login with email and password -> tokens.
Errors that the app shows to the user come back as {"code": "...", "detail": "..."}.
"""
from django.conf import settings
from django.contrib.auth import authenticate
from django.contrib.auth.models import update_last_login
from django.core import signing
from django.core.cache import cache
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import IntegrityError, transaction
from rest_framework import status
from rest_framework.exceptions import ValidationError
from rest_framework.parsers import MultiPartParser
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.tokens import RefreshToken

from core.photos import PhotoError, process_photo
from notifications import send as alerts

from . import otp
from .google import GoogleError, verify_id_token
from .models import User
from .serializers import (
    AdminLoginSerializer,
    GoogleCredentialSerializer,
    MeUpdateSerializer,
    OtpSendSerializer,
    OtpVerifySerializer,
    SignupSerializer,
    StaffSerializer,
    UserSerializer,
)
from .sms import send_otp_sms
from .throttles import IpScopedThrottle

SIGNUP_SALT = 'accounts.signup'
GOOGLE_SALT = 'accounts.google'
APP_ROLES = (User.Role.FARMER, User.Role.BUYER)


def error(code, detail, http_status=status.HTTP_400_BAD_REQUEST, **extra):
    return Response({'code': code, 'detail': detail, **extra}, status=http_status)


def signed_in(request, user, serializer=UserSerializer):
    """Tokens and the user, returned after every successful sign-in or sign-up."""
    refresh = RefreshToken.for_user(user)
    refresh['role'] = user.role
    update_last_login(None, user)
    return {'access': str(refresh.access_token), 'refresh': str(refresh), 'user': serializer(user, context={'request': request}).data}


class IsStaffMember(IsAuthenticated):
    """Signed in with a staff account (admin panel only)."""

    def has_permission(self, request, view):
        return super().has_permission(request, view) and request.user.role == User.Role.STAFF


def app_user(phone):
    """The farmer or buyer with this number, or None (staff accounts do not use OTP login)."""
    return User.objects.filter(phone=phone, role__in=APP_ROLES).first()


def account_problem(phone, purpose):
    """Why a code must not be sent or accepted for this number, as an error Response, or None."""
    registered = User.objects.filter(phone=phone).exists()
    if purpose == 'signup':
        if registered:
            return error('phone_registered', 'This number is already registered. Please log in.', status.HTTP_409_CONFLICT)
        return None
    if purpose == 'google' and not registered:
        return None  # a new number: Google sign-in continues with a sign-up
    user = app_user(phone)
    if purpose == 'google' and user is None:  # a staff number
        return error('phone_registered', 'This number is already registered.', status.HTTP_409_CONFLICT)
    if user is None:
        return error('account_not_found', 'No account uses this number. Please sign up.', status.HTTP_404_NOT_FOUND)
    if not user.is_active:
        return error('account_inactive', 'This account is blocked or inactive. Please contact support.', status.HTTP_403_FORBIDDEN)
    return None


class OtpSendView(APIView):
    """POST {phone, purpose: "signup" | "login"} -> sends a 6-digit code by SMS."""

    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_classes = [IpScopedThrottle]
    throttle_scope = 'otp_send'

    def post(self, request):
        data = OtpSendSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        phone, purpose = data.validated_data['phone'], data.validated_data['purpose']
        if problem := account_problem(phone, purpose):
            return problem
        try:
            code = otp.send_code(phone, purpose)
        except otp.OtpError as e:
            return error(e.code, e.message, e.status, **e.extra)
        send_otp_sms(phone, code)
        body = {'phone': phone, 'expiresIn': settings.OTP_TTL_SECONDS, 'resendIn': settings.OTP_RESEND_SECONDS}
        if settings.OTP_RETURN_CODE:
            body['demoCode'] = code  # development only, so the app can show the code on screen
        return Response(body)


class OtpVerifyView(APIView):
    """POST {phone, purpose, code}.

    login  -> signs the user in: {access, refresh, user}
    signup -> {verificationToken}, which /signup/ accepts for SIGNUP_TOKEN_MAX_AGE seconds.
    """

    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_classes = [IpScopedThrottle]
    throttle_scope = 'otp_verify'

    def post(self, request):
        data = OtpVerifySerializer(data=request.data)
        data.is_valid(raise_exception=True)
        phone, purpose, code = (data.validated_data[k] for k in ('phone', 'purpose', 'code'))
        google = None
        if purpose == 'google':  # checked before the code, so an expired Google step does not use it up
            google = google_profile(data.validated_data.get('googleToken', ''))
            if google is None:
                return google_expired()
        try:
            otp.check_code(phone, purpose, code)
        except otp.OtpError as e:
            return error(e.code, e.message, e.status, **e.extra)
        # The account may have changed while the code was on its way (e.g. blocked, or registered).
        if problem := account_problem(phone, purpose):
            return problem
        if purpose == 'login':
            return Response(signed_in(request, app_user(phone)))
        if google:
            return self.google(request, phone, google)
        token = signing.dumps({'phone': phone}, salt=SIGNUP_SALT)
        return Response({'verificationToken': token, 'expiresIn': settings.SIGNUP_TOKEN_MAX_AGE})

    def google(self, request, phone, google):
        """The number was verified after signing in with Google: link its account, or start a sign-up."""
        if User.objects.filter(google_id=google['sub']).exclude(phone=phone).exists():
            return google_linked()
        user = app_user(phone)
        if user is None:
            token = signing.dumps({'phone': phone, 'google': google}, salt=SIGNUP_SALT)
            return Response({'verificationToken': token, 'expiresIn': settings.SIGNUP_TOKEN_MAX_AGE, 'name': google['name']})
        if not link_google(user, google):
            return google_linked()
        return Response(signed_in(request, user))


def google_profile(token):
    """The Google account in a googleToken from GoogleSignInView, or None if it is invalid or expired."""
    try:
        return signing.loads(token, salt=GOOGLE_SALT, max_age=settings.SIGNUP_TOKEN_MAX_AGE)
    except signing.BadSignature:  # also covers SignatureExpired
        return None


def google_expired():
    return error('google_expired', 'Your Google sign-in has expired. Please continue with Google again.')


def google_linked():
    return error('google_linked', 'This Google account is already linked to another KrushiSetu account.', status.HTTP_409_CONFLICT)


def google_failed(problem):
    unavailable = problem.code in ('google_unavailable', 'google_not_configured')
    return error(problem.code, problem.message, status.HTTP_503_SERVICE_UNAVAILABLE if unavailable else status.HTTP_400_BAD_REQUEST)


def link_google(user, google):
    """Links the Google account to `user`. False if another account got it first."""
    user.google_id, user.google_email = google['sub'], google['email']
    try:
        with transaction.atomic():
            user.save(update_fields=['google_id', 'google_email', 'updated_at'])
    except IntegrityError:
        return False
    return True


class AuthConfigView(APIView):
    """GET {googleClientId}: what the sign-in page needs (null when Google sign-in is not set up)."""

    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request):
        return Response({'googleClientId': settings.GOOGLE_CLIENT_ID or None})


class GoogleSignInView(APIView):
    """POST {credential}: the ID token from Google's button.

    Linked account -> signs in: {access, refresh, user}.
    Not linked yet -> {googleToken, email, name}: the website asks for the mobile number, verifies it
    (otp/send + otp/verify with purpose "google" and this googleToken), which links the account with
    that number or starts a sign-up.
    """

    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_classes = [IpScopedThrottle]
    throttle_scope = 'google_signin'

    def post(self, request):
        data = GoogleCredentialSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        try:
            claims = verify_id_token(data.validated_data['credential'])
        except GoogleError as problem:
            return google_failed(problem)
        google = {'sub': claims['sub'], 'email': claims['email'].lower(), 'name': str(claims.get('name') or '').strip()[:80]}
        user = User.objects.filter(google_id=google['sub']).first()
        if user is None:
            token = signing.dumps(google, salt=GOOGLE_SALT)
            return Response({'googleToken': token, 'email': google['email'], 'name': google['name'], 'expiresIn': settings.SIGNUP_TOKEN_MAX_AGE})
        if user.role not in APP_ROLES:
            return error('google_staff', 'Staff sign in to the admin panel with their email and password.', status.HTTP_403_FORBIDDEN)
        if not user.is_active:
            return error('account_inactive', 'This account is blocked or inactive. Please contact support.', status.HTTP_403_FORBIDDEN)
        if user.google_email != google['email']:  # the Google account's address changed
            user.google_email = google['email']
            user.save(update_fields=['google_email', 'updated_at'])
        return Response(signed_in(request, user))


class MeGoogleView(APIView):
    """Signed-in farmer or buyer. POST {credential}: link a Google account. DELETE: unlink it."""

    throttle_classes = [IpScopedThrottle]
    throttle_scope = 'google_signin'

    def post(self, request):
        if request.user.role not in APP_ROLES:
            return error('google_staff', 'Staff sign in to the admin panel with their email and password.', status.HTTP_403_FORBIDDEN)
        data = GoogleCredentialSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        try:
            claims = verify_id_token(data.validated_data['credential'])
        except GoogleError as problem:
            return google_failed(problem)
        google = {'sub': claims['sub'], 'email': claims['email'].lower()}
        if User.objects.filter(google_id=google['sub']).exclude(pk=request.user.pk).exists() or not link_google(request.user, google):
            return google_linked()
        return Response(UserSerializer(request.user, context={'request': request}).data)

    def delete(self, request):
        user = request.user
        if user.google_id:
            user.google_id = user.google_email = ''
            user.save(update_fields=['google_id', 'google_email', 'updated_at'])
        return Response(UserSerializer(user, context={'request': request}).data)


class SignupView(APIView):
    """POST {verificationToken, role, name, location, state, district, taluka, village, language}."""

    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_classes = [IpScopedThrottle]
    throttle_scope = 'signup'

    def post(self, request):
        data = SignupSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        fields = dict(data.validated_data)
        try:
            verified = signing.loads(fields.pop('verificationToken'), salt=SIGNUP_SALT, max_age=settings.SIGNUP_TOKEN_MAX_AGE)
        except signing.BadSignature:  # also covers SignatureExpired
            return error('verification_expired', 'Your number verification has expired. Please verify it again.')
        phone = verified['phone']
        # Verified after signing in with Google: the new account is linked to it.
        if google := verified.get('google'):
            if User.objects.filter(google_id=google['sub']).exists():
                return google_linked()
            fields.update(google_id=google['sub'], google_email=google['email'])
        registered = error('phone_registered', 'This number is already registered. Please log in.', status.HTTP_409_CONFLICT)
        try:
            with transaction.atomic():
                user = User.objects.create_user(phone=phone, **fields)
        except DjangoValidationError as e:  # model checks, e.g. the number was registered meanwhile
            if 'phone' in e.message_dict:
                return registered
            raise ValidationError(e.message_dict) from None
        except IntegrityError:  # two sign-ups for the same number at the same moment
            return registered
        alerts.user_joined(user)  # staff
        return Response(signed_in(request, user), status=status.HTTP_201_CREATED)


class MeView(APIView):
    """GET the signed-in user; PATCH their name, place or language."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response(UserSerializer(request.user, context={'request': request}).data)

    def patch(self, request):
        data = MeUpdateSerializer(request.user, data=request.data, partial=True)
        data.is_valid(raise_exception=True)
        data.save()
        return Response(UserSerializer(request.user, context={'request': request}).data)


class MePhotoView(APIView):
    """PUT (multipart `photo`): set the profile photo. DELETE: remove it."""

    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser]

    def put(self, request):
        upload = request.FILES.get('photo')
        if not upload:
            return error('photo_count', 'Choose a photo.')
        try:
            photo = process_photo(upload, max_side=settings.PROFILE_PHOTO_MAX_SIDE)
        except PhotoError as problem:
            return error(problem.code, problem.message)
        user = request.user
        old = user.photo.name if user.photo else ''
        user.photo.save(photo.name, photo, save=False)
        user.save(update_fields=['photo', 'updated_at'])
        if old:
            user.photo.storage.delete(old)
        return Response(UserSerializer(user, context={'request': request}).data)

    def delete(self, request):
        user = request.user
        if user.photo:
            user.photo.delete(save=False)
            user.save(update_fields=['photo', 'updated_at'])
        return Response(UserSerializer(user, context={'request': request}).data)


class AdminLoginView(APIView):
    """POST {email, password} -> tokens for staff, for the admin panel."""

    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_classes = [IpScopedThrottle]
    throttle_scope = 'admin_login'

    def post(self, request):
        data = AdminLoginSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        email = data.validated_data['email']
        # Wrong passwords are counted per email, so guessing one account's password from many
        # IP addresses is stopped too. While locked, even the right password is refused.
        failures_key = f'admin-login-failures:{email.strip().lower()}'
        if (cache.get(failures_key) or 0) >= settings.ADMIN_LOGIN_MAX_FAILURES:
            minutes = settings.ADMIN_LOGIN_LOCK_SECONDS // 60
            return error('login_locked', f'Too many wrong passwords. Try again in {minutes} minutes.', status.HTTP_429_TOO_MANY_REQUESTS)
        user = authenticate(request, username=email, password=data.validated_data['password'])
        if user is None or user.role != User.Role.STAFF:
            if cache.add(failures_key, 1, settings.ADMIN_LOGIN_LOCK_SECONDS) is False:
                try:
                    cache.incr(failures_key)
                except ValueError:  # it expired just now
                    cache.set(failures_key, 1, settings.ADMIN_LOGIN_LOCK_SECONDS)
            return error('invalid_credentials', 'Incorrect email or password.', status.HTTP_401_UNAUTHORIZED)
        cache.delete(failures_key)
        return Response(signed_in(request, user, StaffSerializer))


class AdminMeView(APIView):
    """GET the signed-in staff member (the admin panel checks its session with this)."""

    permission_classes = [IsStaffMember]

    def get(self, request):
        return Response(StaffSerializer(request.user).data)
