"""Checks and shrinks uploaded photos (listing photos and profile photos).

Every photo is opened with Pillow (so only real images get through), turned the right way up,
resized to at most LISTING_PHOTO_MAX_SIDE pixels and saved again as JPEG. Saving again also
drops the camera's EXIF data, which can include the farm's GPS position.
"""
import uuid
from io import BytesIO

from django.conf import settings
from django.core.files.base import ContentFile
from PIL import Image, ImageOps, UnidentifiedImageError

ALLOWED_FORMATS = {'JPEG', 'PNG', 'WEBP'}
MAX_PIXELS = 50_000_000  # refuse "decompression bombs" well before Pillow's own limit


class PhotoError(Exception):
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code
        self.message = message


def process_photo(upload, max_side=None):
    """Returns a ContentFile (JPEG) ready to save, or raises PhotoError."""
    if upload.size > settings.LISTING_PHOTO_MAX_BYTES:
        mb = settings.LISTING_PHOTO_MAX_BYTES // (1024 * 1024)
        raise PhotoError('photo_too_large', f'Each photo must be smaller than {mb} MB.')
    try:
        image = Image.open(upload)
        if image.format not in ALLOWED_FORMATS:
            raise PhotoError('photo_invalid', 'Photos must be JPEG, PNG or WebP images.')
        if image.width * image.height > MAX_PIXELS:
            raise PhotoError('photo_invalid', 'This photo is too large. Use a smaller photo.')
        image = ImageOps.exif_transpose(image)
        if image.mode != 'RGB':
            # Transparent PNGs get a white background instead of black.
            background = Image.new('RGB', image.size, 'white')
            rgba = image.convert('RGBA')
            background.paste(rgba, mask=rgba.getchannel('A'))
            image = background
        side = max_side or settings.LISTING_PHOTO_MAX_SIDE
        image.thumbnail((side, side), Image.Resampling.LANCZOS)
        out = BytesIO()
        image.save(out, 'JPEG', quality=82, optimize=True, progressive=True)
    except PhotoError:
        raise
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError):
        raise PhotoError('photo_invalid', 'One of the photos could not be read. Try another photo.')
    return ContentFile(out.getvalue(), name=f'{uuid.uuid4().hex}.jpg')
