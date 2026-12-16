from rest_framework import serializers

from .models import ContactUnlock


class ContactSerializer(serializers.ModelSerializer):
    """An unlocked farmer number, only ever sent to the buyer who unlocked it."""

    farmerId = serializers.IntegerField(source='farmer_id', read_only=True)
    farmerName = serializers.CharField(source='farmer_name')
    listingId = serializers.IntegerField(source='listing_id', read_only=True)
    requirementId = serializers.IntegerField(source='requirement_id', read_only=True)
    crop = serializers.SerializerMethodField()
    unlockedAt = serializers.DateTimeField(source='created_at')
    expiresAt = serializers.DateTimeField(source='expires_at')

    class Meta:
        model = ContactUnlock
        fields = ['id', 'farmerId', 'farmerName', 'phone', 'listingId', 'requirementId', 'crop', 'unlockedAt', 'expiresAt']
        read_only_fields = fields

    def get_crop(self, unlock):
        return {'category': unlock.crop_category, 'variety': unlock.crop_variety}
