from django.contrib import admin, messages
from django.utils.html import format_html

from .models import Listing, ListingPhoto, SearchGap


class PhotoInline(admin.TabularInline):
    model = ListingPhoto
    extra = 0
    fields = ['preview', 'image', 'position']
    readonly_fields = ['preview']

    @admin.display(description='Photo')
    def preview(self, photo):
        if not photo.image:
            return '-'
        return format_html('<img src="{}" style="height:80px;border-radius:8px">', photo.image.url)


@admin.register(SearchGap)
class SearchGapAdmin(admin.ModelAdmin):
    """Searches no active listing matched (Algorithm 8). Written by the search; read-only here."""

    list_display = ['text', 'items', 'searches', 'first_searched_at', 'last_searched_at']
    search_fields = ['text', 'items']
    readonly_fields = list_display

    def has_add_permission(self, request):
        return False


@admin.register(Listing)
class ListingAdmin(admin.ModelAdmin):
    list_display = ['id', 'title', 'owner_link', 'category', 'price_label', 'quantity_label', 'status', 'views', 'boosted', 'created_at']
    list_filter = ['status', 'category', 'grade', 'delivery', 'state']
    search_fields = ['variety', 'location', 'district', 'owner__name', 'owner__phone']
    list_select_related = ['owner']
    readonly_fields = ['owner', 'group', 'price_per_quintal', 'price_per_piece', 'views', 'created_at', 'updated_at']
    date_hierarchy = 'created_at'
    inlines = [PhotoInline]
    actions = ['make_active', 'hide', 'reject']
    fieldsets = [
        (None, {'fields': ['owner', 'status', 'reject_reason']}),
        ('Crop', {'fields': ['category', 'group', 'variety', 'grade', 'description']}),
        ('Price and quantity', {'fields': ['quantity', 'unit', 'price', 'price_unit', 'price_per_quintal', 'price_per_piece', 'negotiable']}),
        ('Place and delivery', {'fields': ['location', 'state', 'district', 'taluka', 'delivery'], 'description': 'Location is shown to buyers: taluka, district, state (never the village).'}),
        ('Boost and stats', {'fields': ['boost_plan', 'boosted_until', 'views', 'created_at', 'updated_at']}),
    ]

    def has_add_permission(self, request):
        return False  # listings are made by farmers in the app

    @admin.display(description='Farmer', ordering='owner__name')
    def owner_link(self, listing):
        return f'{listing.owner.name} ({listing.owner.phone})'

    @admin.display(description='Price')
    def price_label(self, listing):
        return f'₹{listing.price:,.2f} / {listing.get_price_unit_display()}'

    @admin.display(description='Quantity')
    def quantity_label(self, listing):
        return f'{listing.quantity.normalize():,f} {listing.get_unit_display()}'

    @admin.display(description='Boosted', boolean=True)
    def boosted(self, listing):
        return listing.is_boosted

    def _set_status(self, request, queryset, new_status, reason=''):
        count = queryset.exclude(status=Listing.Status.DELETED).update(status=new_status, reject_reason=reason)
        self.message_user(request, f'{count} listing(s) updated.', messages.SUCCESS)

    @admin.action(description='Make live (active)')
    def make_active(self, request, queryset):
        self._set_status(request, queryset, Listing.Status.ACTIVE)

    @admin.action(description='Hide from buyers')
    def hide(self, request, queryset):
        self._set_status(request, queryset, Listing.Status.INACTIVE)

    @admin.action(description='Reject (edit the listing to give a specific reason)')
    def reject(self, request, queryset):
        self._set_status(request, queryset, Listing.Status.REJECTED, 'Rejected by Krushisetu staff.')
