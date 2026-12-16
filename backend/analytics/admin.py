from django.contrib import admin

from .models import ActiveDay, DailyCount, SavedReport


@admin.register(DailyCount)
class DailyCountAdmin(admin.ModelAdmin):
    list_display = ['day', 'name', 'count']
    list_filter = ['name']
    date_hierarchy = 'day'

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False


@admin.register(ActiveDay)
class ActiveDayAdmin(admin.ModelAdmin):
    list_display = ['day', 'user', 'role']
    list_filter = ['role']
    date_hierarchy = 'day'
    raw_id_fields = ['user']

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False


@admin.register(SavedReport)
class SavedReportAdmin(admin.ModelAdmin):
    list_display = ['name', 'kind', 'source', 'created_by_name', 'created_at']
    list_filter = ['kind', 'source']
    readonly_fields = ['created_by', 'created_by_name', 'created_at', 'updated_at']
