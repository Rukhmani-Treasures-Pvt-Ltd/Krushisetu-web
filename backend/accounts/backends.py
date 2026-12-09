from django.contrib.auth import get_user_model
from django.contrib.auth.backends import ModelBackend
from django.core.exceptions import ValidationError

from .validators import normalize_phone


class PhoneOrEmailBackend(ModelBackend):
    """Password sign-in for staff, with either their email or their mobile number.

    Used by the Django admin site and the admin panel login. Farmers and buyers have no
    usable password, so this never signs them in; they use an OTP instead.
    """

    def authenticate(self, request, username=None, password=None, **kwargs):
        User = get_user_model()
        username = username or kwargs.get(User.USERNAME_FIELD)
        if not username or password is None:
            return None
        try:
            if '@' in username:
                user = User.objects.get(email__iexact=username.strip())
            else:
                user = User.objects.get(phone=normalize_phone(username))
        except (User.DoesNotExist, User.MultipleObjectsReturned, ValidationError):
            # Run the hasher anyway so a missing account takes as long as a wrong password.
            User().set_password(password)
            return None
        if user.check_password(password) and self.user_can_authenticate(user):
            return user
        return None
