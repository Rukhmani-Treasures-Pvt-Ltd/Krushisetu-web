from django.contrib.auth.base_user import BaseUserManager

from .validators import normalize_phone


class UserManager(BaseUserManager):
    """Creates users keyed by mobile number. Farmers and buyers sign in with an OTP, so they
    get no usable password; staff get a password for the admin panel."""

    use_in_migrations = True

    def _create_user(self, phone, password, **fields):
        if fields.get('email'):
            fields['email'] = self.normalize_email(fields['email']).lower()
        user = self.model(phone=normalize_phone(phone), **fields)
        if password:
            user.set_password(password)
        else:
            user.set_unusable_password()
        user.full_clean(exclude=['password'])
        user.save(using=self._db)
        return user

    def create_user(self, phone, password=None, **fields):
        fields.setdefault('is_staff', False)
        fields.setdefault('is_superuser', False)
        return self._create_user(phone, password, **fields)

    def create_superuser(self, phone, password=None, **fields):
        fields['role'] = self.model.Role.STAFF
        fields['is_staff'] = True
        fields['is_superuser'] = True
        if not password:
            raise ValueError('A superuser needs a password.')
        if not fields.get('email'):
            raise ValueError('A superuser needs an email address (used to sign in to the admin panel).')
        return self._create_user(phone, password, **fields)
