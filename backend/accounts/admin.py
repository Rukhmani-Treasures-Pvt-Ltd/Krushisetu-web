from django import forms
from django.core.exceptions import ValidationError
from django.contrib import admin
from django.contrib.admin.forms import AdminAuthenticationForm
from django.contrib.auth.admin import UserAdmin as BaseUserAdmin
from django.contrib.auth.forms import AdminUserCreationForm, UserChangeForm

from .models import User
from .validators import normalize_phone


class PhoneFormMixin:
    def clean_phone(self):
        try:
            return normalize_phone(self.cleaned_data['phone'])
        except ValidationError as error:
            raise forms.ValidationError(error.messages[0]) from None


class UserCreateForm(PhoneFormMixin, AdminUserCreationForm):
    """Adding a user in the Django admin. Farmers and buyers sign in with an OTP, so choose
    "Disabled" for password-based authentication; staff need a password."""

    class Meta:
        model = User
        fields = ('phone', 'name', 'role', 'email')


class StaffLoginForm(AdminAuthenticationForm):
    """Django admin sign-in with email or mobile number (see backends.PhoneOrEmailBackend).

    The default form is labelled and sized for the login field (mobile number, 13 characters),
    which would cut off an email address.
    """

    error_messages = {
        **AdminAuthenticationForm.error_messages,
        'invalid_login': 'Please enter the correct email (or mobile number) and password for a staff account.',
    }

    def __init__(self, request=None, *args, **kwargs):
        super().__init__(request, *args, **kwargs)
        username = self.fields['username']
        username.label = 'Email or mobile number'
        username.max_length = 254
        username.widget.attrs.update(maxlength=254, autocomplete='username')


admin.site.login_form = StaffLoginForm


class UserEditForm(PhoneFormMixin, UserChangeForm):
    class Meta:
        model = User
        fields = '__all__'


@admin.register(User)
class UserAdmin(BaseUserAdmin):
    form = UserEditForm
    add_form = UserCreateForm
    list_display = ('phone', 'name', 'role', 'district', 'state', 'is_active', 'date_joined', 'last_login')
    list_filter = ('role', 'is_active', 'is_staff', 'language', 'state')
    search_fields = ('phone', 'name', 'email', 'district', 'village')
    ordering = ('-date_joined',)
    readonly_fields = ('date_joined', 'updated_at', 'last_login', 'contact_credits', 'google_email', 'google_id')
    fieldsets = (
        (None, {'fields': ('phone', 'name', 'role', 'email', 'password')}),
        ('Place', {'fields': ('location', 'state', 'district', 'taluka', 'village', 'language')}),
        ('Buyer', {'fields': ('photo', 'contact_credits'), 'description': 'Change credits under Buyers → Credit history.'}),
        ('Sign in with Google', {'fields': ('google_email', 'google_id'), 'classes': ('collapse',)}),
        ('Access', {'fields': ('is_active', 'is_staff', 'is_superuser', 'groups', 'user_permissions')}),
        ('Dates', {'fields': ('date_joined', 'last_login', 'updated_at')}),
    )
    add_fieldsets = (
        (None, {'classes': ('wide',), 'fields': ('phone', 'name', 'role', 'email', 'usable_password', 'password1', 'password2')}),
    )
