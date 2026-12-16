from django.contrib import admin

from .models import Payment


@admin.register(Payment)
class PaymentAdmin(admin.ModelAdmin):
    """Read-only: payments change only through the checkout, the webhook and the admin panel's refund."""

    list_display = ('created_at', 'user_name', 'kind', 'item', 'amount', 'status', 'test', 'order_id')
    list_filter = ('status', 'kind', 'test', 'gateway')
    search_fields = ('order_id', 'payment_id', 'user_name', 'user_phone')

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False
