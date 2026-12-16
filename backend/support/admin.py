from django.contrib import admin

from .models import Ticket, TicketMessage


class MessageInline(admin.TabularInline):
    model = TicketMessage
    extra = 0
    fields = ['created_at', 'kind', 'author_name', 'internal', 'text']
    readonly_fields = fields


@admin.register(Ticket)
class TicketAdmin(admin.ModelAdmin):
    list_display = ['id', 'subject', 'user', 'topic', 'status', 'priority', 'assignee', 'waiting_on', 'updated_at']
    list_filter = ['status', 'priority', 'topic']
    search_fields = ['subject', 'user__name', 'user__phone']
    raw_id_fields = ['user', 'assignee']
    inlines = [MessageInline]
