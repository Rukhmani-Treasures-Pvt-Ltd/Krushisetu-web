"""Converts photos saved before the WebP change (JPEG and others) to WebP and deletes the old files.

    python manage.py convert_photos_to_webp            # convert
    python manage.py convert_photos_to_webp --dry-run  # only list what would change

Covers listing photos, profile photos and blog covers. Each file keeps its name with a .webp ending,
in the same folder. The database points to the new file before the old one is deleted, so a photo
is never missing. Safe to run again: files that are already WebP are skipped.
"""
from pathlib import PurePosixPath

from django.conf import settings
from django.core.files.base import ContentFile
from django.core.management.base import BaseCommand
from django.db import transaction
from PIL import Image

from accounts.models import User
from content.models import Article
from core.photos import to_webp
from listings.models import ListingPhoto


def targets():
    """(label, queryset, field name, longest side) for every kind of stored photo."""
    from content.views import COVER_SIDE

    return [
        ('listing photo', ListingPhoto.objects.all(), 'image', settings.LISTING_PHOTO_MAX_SIDE),
        ('profile photo', User.objects.exclude(photo=''), 'photo', settings.PROFILE_PHOTO_MAX_SIDE),
        ('blog cover', Article.objects.exclude(cover=''), 'cover', COVER_SIDE),
    ]


class Command(BaseCommand):
    help = 'Converts stored photos that are not WebP yet to WebP and deletes the old files.'

    def add_arguments(self, parser):
        parser.add_argument('--dry-run', action='store_true', help='only list the photos that would be converted')

    def handle(self, *args, dry_run=False, **options):
        done = failed = 0
        for label, queryset, field, side in targets():
            for item in queryset.iterator():
                file = getattr(item, field)
                if not file or file.name.lower().endswith('.webp'):
                    continue
                old = file.name
                new = str(PurePosixPath(old).with_suffix('.webp'))
                if dry_run:
                    self.stdout.write(f'would convert {label} {item.pk}: {old} -> {new}')
                    continue
                storage = file.storage
                try:
                    with storage.open(old, 'rb') as source, Image.open(source) as image:
                        data = to_webp(image, side)
                except (OSError, ValueError, Image.DecompressionBombError) as problem:
                    failed += 1
                    self.stderr.write(f'skipped {label} {item.pk}: {old} could not be read ({problem})')
                    continue
                saved = storage.save(new, ContentFile(data))  # a free name if `new` is taken
                with transaction.atomic():
                    type(item).objects.filter(pk=item.pk).update(**{field: saved})
                    transaction.on_commit(lambda old=old: storage.delete(old))
                done += 1
                self.stdout.write(f'converted {label} {item.pk}: {old} -> {saved}')
        if not dry_run:
            self.stdout.write(self.style.SUCCESS(f'{done} converted, {failed} skipped'))
