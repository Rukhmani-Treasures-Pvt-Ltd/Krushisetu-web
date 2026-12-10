from django import forms
from django.contrib import admin

from .credits import change_credits
from .models import ContactUnlock, CreditEntry, SavedListing


class CreditAdjustForm(forms.ModelForm):
    class Meta:
        model = CreditEntry
        fields = ['buyer', 'change', 'note']

    def clean(self):
        data = super().clean()
        buyer, change = data.get('buyer'), data.get('change')
        if buyer is None or change is None:
            return data
        if buyer.role != 'buyer':
            self.add_error('buyer', 'Credits are only for buyer accounts.')
        elif change == 0:
            self.add_error('change', 'Enter how many credits to add (e.g. 5) or take away (e.g. -2).')
        elif buyer.contact_credits + change < 0:
            self.add_error('change', f'This buyer only has {buyer.contact_credits} credits.')
        if not data.get('note'):
            self.add_error('note', 'Say why, e.g. "Refund for wrong number".')
        return data


@admin.register(CreditEntry)
class CreditEntryAdmin(admin.ModelAdmin):
    """Credit history. "Add" here gives or takes credits (e.g. a refund); entries cannot be edited."""

    list_display = ['created_at', 'buyer', 'change', 'balance_after', 'reason', 'pack', 'test_mode', 'note']
    list_filter = ['reason', 'test_mode', 'pack']
    search_fields = ['buyer__phone', 'buyer__name', 'note']
    list_select_related = ['buyer']
    autocomplete_fields = ['buyer']
    form = CreditAdjustForm
    fields = ['buyer', 'change', 'note']

    def get_readonly_fields(self, request, obj=None):
        return [] if obj is None else ['buyer', 'change', 'balance_after', 'reason', 'pack', 'amount_paid', 'test_mode', 'note', 'created_by', 'created_at']

    def get_fields(self, request, obj=None):
        return self.fields if obj is None else self.get_readonly_fields(request, obj)

    def has_change_permission(self, request, obj=None):
        return obj is None or request.method == 'GET'

    def has_delete_permission(self, request, obj=None):
        return False

    def save_model(self, request, obj, form, change):
        # Goes through change_credits so the balance and the history stay in step.
        entry = change_credits(obj.buyer_id, obj.change, CreditEntry.Reason.STAFF, note=obj.note, created_by=request.user)
        obj.pk, obj.balance_after = entry.pk, entry.balance_after


@admin.register(ContactUnlock)
class ContactUnlockAdmin(admin.ModelAdmin):
    list_display = ['created_at', 'expires_at', 'buyer', 'farmer_name', 'phone', 'crop_variety', 'listing']
    search_fields = ['buyer__phone', 'buyer__name', 'farmer_name', 'phone']
    list_select_related = ['buyer', 'listing']
    readonly_fields = ['buyer', 'farmer', 'listing', 'farmer_name', 'phone', 'crop_category', 'crop_variety', 'created_at', 'expires_at']

    def has_add_permission(self, request):
        return False


@admin.register(SavedListing)
class SavedListingAdmin(admin.ModelAdmin):
    list_display = ['created_at', 'user', 'listing']
    list_select_related = ['user', 'listing']
    readonly_fields = ['user', 'listing', 'created_at']

    def has_add_permission(self, request):
        return False
