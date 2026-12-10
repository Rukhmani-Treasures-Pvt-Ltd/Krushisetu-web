from django.contrib import admin

from .models import Activity


@admin.register(Activity)
class ActivityAdmin(admin.ModelAdmin):
    """Read-only: entries are written by the admin panel API."""

    list_display = ['created_at', 'actor_name', 'action', 'target_type', 'target_id', 'summary']
    list_filter = ['action', 'target_type']
    search_fields = ['actor_name', 'summary']

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False
