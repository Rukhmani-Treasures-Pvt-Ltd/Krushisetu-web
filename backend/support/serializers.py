from rest_framework import serializers

from accounts.models import User
from accounts.serializers import TrimmedChar

from .models import Ticket, TicketMessage

# ---------- input ----------


class TicketWriteSerializer(serializers.Serializer):
    topic = serializers.ChoiceField(choices=Ticket.Topic.choices)
    subject = TrimmedChar(min_length=5, max_length=120)
    message = TrimmedChar(min_length=10, max_length=2000)


class MessageWriteSerializer(serializers.Serializer):
    text = TrimmedChar(min_length=2, max_length=2000)


class StaffMessageSerializer(MessageWriteSerializer):
    note = serializers.BooleanField(default=False)      # internal note: the user never sees it
    resolve = serializers.BooleanField(default=False)   # reply and mark the ticket resolved

    def validate(self, data):
        if data['note'] and data['resolve']:
            raise serializers.ValidationError({'resolve': 'A note cannot resolve the ticket. Send a reply instead.'})
        return data


class TicketChangeSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=Ticket.Status.choices, required=False)
    priority = serializers.ChoiceField(choices=Ticket.Priority.choices, required=False)
    assigneeId = serializers.IntegerField(required=False, allow_null=True)

    def validate_assigneeId(self, pk):
        if pk is None:
            return None
        member = User.objects.filter(pk=pk, role=User.Role.STAFF, is_active=True).first()
        if member is None:
            raise serializers.ValidationError('Pick an active staff member.')
        return member

    def validate(self, data):
        if not data:
            raise serializers.ValidationError('Nothing to change.')
        if 'assigneeId' in data:
            data['assignee'] = data.pop('assigneeId')
        return data


# ---------- output ----------


class MessageSerializer(serializers.ModelSerializer):
    """One line of the conversation. `by` is the staff member's name (None on the user's own lines)."""

    by = serializers.SerializerMethodField()
    at = serializers.DateTimeField(source='created_at')

    class Meta:
        model = TicketMessage
        fields = ['id', 'kind', 'by', 'text', 'at']
        read_only_fields = fields

    def get_by(self, message):
        return None if message.kind == TicketMessage.Kind.USER else message.author_name or None


class StaffMessageOutSerializer(MessageSerializer):
    by = serializers.CharField(source='author_name')
    byId = serializers.IntegerField(source='author_id')

    class Meta(MessageSerializer.Meta):
        fields = ['id', 'kind', 'by', 'byId', 'text', 'internal', 'at']
        read_only_fields = fields


def last_line(ticket):
    """{kind, text, at} of the newest message the user can see (annotated by the view)."""
    if not getattr(ticket, 'last_text', None):
        return None
    return {'kind': ticket.last_kind, 'text': ticket.last_text[:160], 'at': ticket.last_at}


class TicketSerializer(serializers.ModelSerializer):
    """A ticket in the user's own list."""

    waitingOn = serializers.CharField(source='waiting_on')
    createdAt = serializers.DateTimeField(source='created_at')
    updatedAt = serializers.DateTimeField(source='updated_at')
    last = serializers.SerializerMethodField()

    class Meta:
        model = Ticket
        fields = ['id', 'topic', 'subject', 'status', 'waitingOn', 'createdAt', 'updatedAt', 'last']
        read_only_fields = fields

    def get_last(self, ticket):
        return last_line(ticket)


class TicketDetailSerializer(TicketSerializer):
    messages = serializers.SerializerMethodField()
    closedAt = serializers.DateTimeField(source='closed_at')

    class Meta(TicketSerializer.Meta):
        fields = ['id', 'topic', 'subject', 'status', 'waitingOn', 'createdAt', 'updatedAt', 'closedAt', 'messages']
        read_only_fields = fields

    def get_messages(self, ticket):
        return MessageSerializer([m for m in ticket.messages.all() if not m.internal], many=True).data


def staff_ref(user):
    return {'id': user.pk, 'name': user.name or user.email} if user else None


class AdminTicketSerializer(serializers.ModelSerializer):
    """A ticket in the staff queue."""

    user = serializers.SerializerMethodField()
    assignee = serializers.SerializerMethodField()
    waitingOn = serializers.CharField(source='waiting_on')
    replies = serializers.IntegerField(source='reply_count', default=0)
    createdAt = serializers.DateTimeField(source='created_at')
    updatedAt = serializers.DateTimeField(source='updated_at')
    resolvedAt = serializers.DateTimeField(source='resolved_at')
    closedAt = serializers.DateTimeField(source='closed_at')
    last = serializers.SerializerMethodField()

    class Meta:
        model = Ticket
        fields = ['id', 'topic', 'subject', 'status', 'priority', 'waitingOn', 'user', 'assignee', 'replies',
                  'createdAt', 'updatedAt', 'resolvedAt', 'closedAt', 'last']
        read_only_fields = fields

    def get_user(self, ticket):
        from adminpanel.serializers import person

        return person(ticket.user)

    def get_assignee(self, ticket):
        return staff_ref(ticket.assignee)

    def get_last(self, ticket):
        return last_line(ticket)


class AdminTicketDetailSerializer(AdminTicketSerializer):
    messages = StaffMessageOutSerializer(many=True, read_only=True)
    otherTickets = serializers.IntegerField(source='other_tickets', default=0)

    class Meta(AdminTicketSerializer.Meta):
        fields = AdminTicketSerializer.Meta.fields + ['otherTickets', 'messages']
        read_only_fields = fields

    def get_user(self, ticket):
        user = super().get_user(ticket)
        u = ticket.user
        return {**user, 'state': u.state, 'district': u.district, 'joinedAt': u.date_joined,
                'credits': u.contact_credits if u.role == User.Role.BUYER else None}
