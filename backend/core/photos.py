"""Checks uploaded photos and turns every one into a WebP file (listing, profile and cover photos).

A photo can come in any common format (JPEG, PNG, WebP, AVIF, GIF, BMP, TIFF, and HEIC/HEIF from
phones when the pillow-heif package is installed). It is opened with Pillow (so only real images
get through), turned the right way up, resized to at most LISTING_PHOTO_MAX_SIDE pixels and saved
again as WebP. Only that WebP file is kept:
- the uploaded file is never saved; it is closed as soon as it has been read, which also deletes
  Django's temporary copy of a large upload;
- saving again drops the camera's EXIF data, which can include the farm's GPS position.
"""
import uuid
from io import BytesIO

from django.conf import settings
from django.core.files.base import ContentFile
from PIL import Image, ImageOps, UnidentifiedImageError

try:  # HEIC/HEIF photos from iPhones and some Android phones
    from pillow_heif import register_heif_opener
except ImportError:
    HEIF = False
else:
    register_heif_opener()
    HEIF = True

# MPO is how Pillow names the JPEGs that many phone cameras save.
ALLOWED_FORMATS = {'JPEG', 'MPO', 'PNG', 'WEBP', 'AVIF', 'GIF', 'BMP', 'TIFF'} | ({'HEIF'} if HEIF else set())
MAX_PIXELS = 50_000_000  # refuse "decompression bombs" well before Pillow's own limit
WEBP_QUALITY = 80


class PhotoError(Exception):
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code
        self.message = message


def to_webp(image, max_side):
    image = ImageOps.exif_transpose(image)
    if image.mode != 'RGB':
        # Transparent photos get a white background instead of black.
        background = Image.new('RGB', image.size, 'white')
        rgba = image.convert('RGBA')
        background.paste(rgba, mask=rgba.getchannel('A'))
        image = background
    image.thumbnail((max_side, max_side), Image.Resampling.LANCZOS)
    out = BytesIO()
    image.save(out, 'WEBP', quality=WEBP_QUALITY, method=4)
    return out.getvalue()


def process_photo(upload, max_side=None):
    """Returns a ContentFile (WebP) ready to save, or raises PhotoError. Always closes `upload`."""
    try:
        if upload.size > settings.LISTING_PHOTO_MAX_BYTES:
            mb = settings.LISTING_PHOTO_MAX_BYTES // (1024 * 1024)
            raise PhotoError('photo_too_large', f'Each photo must be smaller than {mb} MB.')
        with Image.open(upload) as image:
            if image.format not in ALLOWED_FORMATS:
                raise PhotoError('photo_invalid', 'This file is not a photo we can use. Try another photo.')
            if image.width * image.height > MAX_PIXELS:
                raise PhotoError('photo_invalid', 'This photo is too large. Use a smaller photo.')
            # Animated GIF/WebP: only the first frame is used.
            data = to_webp(image, max_side or settings.LISTING_PHOTO_MAX_SIDE)
    except PhotoError:
        raise
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError):
        raise PhotoError('photo_invalid', 'One of the photos could not be read. Try another photo.')
    finally:
        upload.close()
    return ContentFile(data, name=f'{uuid.uuid4().hex}.webp')
