from django.db import transaction
from django.db.models.signals import post_delete
from django.dispatch import receiver

from .models import ListingPhoto


@receiver(post_delete, sender=ListingPhoto)
def delete_photo_file(sender, instance, **kwargs):
    """Remove the image file once the row is really gone (after the transaction commits)."""
    if instance.image:
        storage, name = instance.image.storage, instance.image.name
        transaction.on_commit(lambda: storage.delete(name))
