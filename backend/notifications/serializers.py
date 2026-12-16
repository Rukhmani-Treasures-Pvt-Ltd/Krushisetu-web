from rest_framework import serializers

from accounts.validators import STATE_CHOICES

from .models import Broadcast, Notification


class NotificationSerializer(serializers.ModelSerializer):
    """The app writes the sentence from `kind` and `data`, in the user's language."""

    read = serializers.SerializerMethodField()
    createdAt = serializers.DateTimeField(source='created_at')

    class Meta:
        model = Notification
        fields = ['id', 'kind', 'data', 'link', 'read', 'createdAt']
        read_only_fields = fields

    def get_read(self, notification):
        return notification.read_at is not None


class ReadSerializer(serializers.Serializer):
    read = serializers.BooleanField()


class BroadcastWriteSerializer(serializers.Serializer):
    title = serializers.CharField(max_length=60, trim_whitespace=True)
    message = serializers.CharField(max_length=300, trim_whitespace=True)
    audience = serializers.ChoiceField(choices=Broadcast.Audience.choices, default=Broadcast.Audience.ALL)
    state = serializers.ChoiceField(choices=STATE_CHOICES, required=False, allow_blank=True, default='')
    district = serializers.CharField(max_length=60, required=False, allow_blank=True, default='', trim_whitespace=True)

    def validate(self, data):
        if data['district'] and not data['state']:
            raise serializers.ValidationError({'district': 'Pick the state first.'})
        return data


class BroadcastSerializer(serializers.ModelSerializer):
    delivered = serializers.IntegerField(read_only=True, default=0)
    sentBy = serializers.CharField(source='sent_by_name')
    sentAt = serializers.DateTimeField(source='created_at')

    class Meta:
        model = Broadcast
        fields = ['id', 'title', 'message', 'audience', 'state', 'district', 'reach', 'delivered', 'sentBy', 'sentAt']
        read_only_fields = fields
