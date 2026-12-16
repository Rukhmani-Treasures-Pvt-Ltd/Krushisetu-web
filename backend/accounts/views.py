"""Sign-up and login API.

Farmers and buyers:  otp/send -> otp/verify -> (signup) -> tokens.
Staff (admin panel): admin/login with email and password -> tokens.
Errors that the app shows to the user come back as {"code": "...", "detail": "..."}.
"""
from django.conf import settings
from django.contrib.auth import authenticate
from django.contrib.auth.models import update_last_login
from django.core import signing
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
from .models import User
from .serializers import (
    AdminLoginSerializer,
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
    if purpose == 'signup':
        if User.objects.filter(phone=phone).exists():
            return error('phone_registered', 'This number is already registered. Please log in.', status.HTTP_409_CONFLICT)
        return None
    user = app_user(phone)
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
        try:
            otp.check_code(phone, purpose, code)
        except otp.OtpError as e:
            return error(e.code, e.message, e.status, **e.extra)
        # The account may have changed while the code was on its way (e.g. blocked, or registered).
        if problem := account_problem(phone, purpose):
            return problem
        if purpose == 'login':
            return Response(signed_in(request, app_user(phone)))
        token = signing.dumps({'phone': phone}, salt=SIGNUP_SALT)
        return Response({'verificationToken': token, 'expiresIn': settings.SIGNUP_TOKEN_MAX_AGE})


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
            phone = signing.loads(fields.pop('verificationToken'), salt=SIGNUP_SALT, max_age=settings.SIGNUP_TOKEN_MAX_AGE)['phone']
        except signing.BadSignature:  # also covers SignatureExpired
            return error('verification_expired', 'Your number verification has expired. Please verify it again.')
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
        user = authenticate(request, username=data.validated_data['email'], password=data.validated_data['password'])
        if user is None or user.role != User.Role.STAFF:
            return error('invalid_credentials', 'Incorrect email or password.', status.HTTP_401_UNAUTHORIZED)
        return Response(signed_in(request, user, StaffSerializer))


class AdminMeView(APIView):
    """GET the signed-in staff member (the admin panel checks its session with this)."""

    permission_classes = [IsStaffMember]

    def get(self, request):
        return Response(StaffSerializer(request.user).data)
