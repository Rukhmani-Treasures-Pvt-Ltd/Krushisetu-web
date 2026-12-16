from django.contrib import admin

from .models import Broadcast, Notification


@admin.register(Notification)
class NotificationAdmin(admin.ModelAdmin):
    list_display = ['user', 'kind', 'created_at', 'read_at', 'hidden']
    list_filter = ['kind', 'hidden']
    search_fields = ['user__phone', 'user__name']
    raw_id_fields = ['user', 'broadcast']
    readonly_fields = ['created_at']


@admin.register(Broadcast)
class BroadcastAdmin(admin.ModelAdmin):
    list_display = ['title', 'audience', 'state', 'district', 'reach', 'sent_by_name', 'created_at']
    list_filter = ['audience']
    readonly_fields = ['reach', 'sent_by', 'sent_by_name', 'created_at']
