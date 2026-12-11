from django.contrib import admin

from .models import Offer, Requirement


class OfferInline(admin.TabularInline):
    model = Offer
    extra = 0
    fields = ['farmer', 'price', 'quantity', 'listing', 'message', 'status', 'created_at']
    readonly_fields = fields
    can_delete = False

    def has_add_permission(self, request, obj=None):
        return False


@admin.register(Requirement)
class RequirementAdmin(admin.ModelAdmin):
    list_display = ['id', 'title', 'buyer', 'quantity', 'unit', 'price', 'needed_by', 'district', 'status', 'created_at']
    list_filter = ['status', 'category', 'state']
    search_fields = ['variety', 'district', 'buyer__name', 'buyer__phone']
    list_select_related = ['buyer']
    readonly_fields = ['buyer', 'created_at', 'updated_at', 'closed_at']
    date_hierarchy = 'created_at'
    inlines = [OfferInline]
