import os
import shutil
import tempfile
from io import BytesIO, StringIO
from unittest.mock import patch

from django.core.files.base import ContentFile
from django.core.files.storage import default_storage
from django.core.files.uploadedfile import SimpleUploadedFile, TemporaryUploadedFile
from django.core.management import call_command
from django.test import SimpleTestCase, TestCase, override_settings
from PIL import Image

from accounts.models import User
from listings.models import Listing, ListingPhoto
from core.photos import HEIF, PhotoError, process_photo


def upload(fmt, size=(1600, 1200), mode='RGB', name='photo', **save):
    out = BytesIO()
    color = (40, 160, 60, 128) if mode == 'RGBA' else (40, 160, 60)
    Image.new(mode, size, color).save(out, fmt, **save)
    return SimpleUploadedFile(f'{name}.{fmt.lower()}', out.getvalue(), content_type=f'image/{fmt.lower()}')


def opened(result):
    return Image.open(BytesIO(result.read()))


class HealthTests(TestCase):
    def test_working_services_report_ok(self):
        response = self.client.get('/api/health/')
        self.assertEqual((response.status_code, response.json()), (200, {'status': 'ok', 'database': 'ok', 'cache': 'ok'}))

    @override_settings(DEBUG=False)
    def test_the_live_site_hides_why_a_service_failed(self):
        with patch('core.views.ping_database', side_effect=RuntimeError('host db, user krushisetu')), self.assertLogs('core.views', 'ERROR') as logs:
            response = self.client.get('/api/health/')
        self.assertEqual((response.status_code, response.json()['database']), (503, 'error'))
        self.assertIn('user krushisetu', logs.output[0])  # staff still find it in the log


@override_settings(LISTING_PHOTO_MAX_SIDE=1280, LISTING_PHOTO_MAX_BYTES=5 * 1024 * 1024)
class ProcessPhotoTests(SimpleTestCase):
    def test_every_common_format_becomes_a_resized_webp(self):
        for fmt, mode in [('JPEG', 'RGB'), ('PNG', 'RGBA'), ('WEBP', 'RGB'), ('AVIF', 'RGB'), ('GIF', 'P'), ('BMP', 'RGB'), ('TIFF', 'RGB')]:
            with self.subTest(fmt):
                result = process_photo(upload(fmt, size=(1920, 640), mode='RGB' if mode == 'P' else mode))
                self.assertTrue(result.name.endswith('.webp'))
                with opened(result) as image:
                    self.assertEqual((image.format, image.size, image.mode), ('WEBP', (1280, 427), 'RGB'))

    def test_heic_photos_from_phones_become_webp(self):
        self.assertTrue(HEIF, 'pillow-heif is not installed')
        with opened(process_photo(upload('HEIF', size=(1600, 1200)))) as image:
            self.assertEqual((image.format, image.size), ('WEBP', (1280, 960)))

    def test_small_photos_are_not_enlarged_and_max_side_can_be_changed(self):
        with opened(process_photo(upload('JPEG', size=(300, 200)))) as image:
            self.assertEqual(image.size, (300, 200))
        with opened(process_photo(upload('JPEG'), max_side=400)) as image:
            self.assertEqual(image.size, (400, 300))

    def test_camera_details_and_gps_are_removed_and_rotation_is_applied(self):
        exif = Image.Exif()
        exif[0x0112] = 6  # orientation: rotate 90°
        exif[0x010F] = 'PhoneMaker'
        exif.get_ifd(0x8825)[2] = (18.0, 31.0, 12.0)  # GPS latitude
        with opened(process_photo(upload('JPEG', size=(400, 200), exif=exif))) as image:
            self.assertEqual(image.size, (200, 400))
            self.assertEqual(len(image.getexif()), 0)
            self.assertNotIn('exif', image.info)

    def test_large_uploads_kept_in_a_temporary_file_are_deleted_after_reading(self):
        data = upload('PNG').read()
        temp = TemporaryUploadedFile('big.png', 'image/png', len(data), None)
        temp.write(data)
        temp.seek(0)
        path = temp.temporary_file_path()
        self.assertTrue(os.path.exists(path))
        process_photo(temp)
        self.assertFalse(os.path.exists(path))

    def test_bad_files_are_refused_and_still_closed(self):
        fake = SimpleUploadedFile('virus.jpg', b'not really an image', content_type='image/jpeg')
        with self.assertRaises(PhotoError) as caught:
            process_photo(fake)
        self.assertEqual(caught.exception.code, 'photo_invalid')
        self.assertTrue(fake.closed)
        pdf = SimpleUploadedFile('x.pdf', BytesIO().getvalue(), content_type='application/pdf')
        with self.assertRaises(PhotoError):
            process_photo(pdf)
        with self.settings(LISTING_PHOTO_MAX_BYTES=100), self.assertRaises(PhotoError) as caught:
            process_photo(upload('JPEG'))
        self.assertEqual(caught.exception.code, 'photo_too_large')

    def test_animated_photos_use_the_first_frame(self):
        frames = [Image.new('RGB', (100, 100), color) for color in ('red', 'blue')]
        out = BytesIO()
        frames[0].save(out, 'GIF', save_all=True, append_images=frames[1:])
        result = process_photo(SimpleUploadedFile('a.gif', out.getvalue(), content_type='image/gif'))
        with opened(result) as image:
            self.assertFalse(getattr(image, 'is_animated', False))
            red, green, blue = image.convert('RGB').getpixel((50, 50))
            self.assertGreater(red, 200)
            self.assertLess(blue, 60)


class ConvertCommandTests(TestCase):
    def setUp(self):
        self.media = tempfile.mkdtemp(prefix='krushisetu-test-media-')
        self.addCleanup(shutil.rmtree, self.media, ignore_errors=True)
        overridden = self.settings(MEDIA_ROOT=self.media)
        overridden.enable()
        self.addCleanup(overridden.disable)

    def jpeg_file(self, name, size=(2000, 1500)):
        out = BytesIO()
        Image.new('RGB', size, (200, 60, 40)).save(out, 'JPEG')
        return default_storage.save(name, ContentFile(out.getvalue()))

    def test_old_jpeg_photos_become_webp_and_the_jpegs_are_deleted(self):
        farmer = User.objects.create_user(phone='+919876500011', role='farmer', name='Old Photos')
        listing = Listing.objects.create(owner=farmer, category='wheat', variety='Lokwan', grade='A', quantity=5, unit='quintal',
                                         price=2500, location='Indore', state='Madhya Pradesh', district='Indore', delivery='pickup')
        photo = ListingPhoto.objects.create(listing=listing, image=self.jpeg_file(f'listings/{listing.pk}/a.jpg'))
        User.objects.filter(pk=farmer.pk).update(photo=self.jpeg_file(f'profiles/{farmer.pk}/me.jpg', size=(900, 900)))
        old = [default_storage.path(name) for name in (photo.image.name, f'profiles/{farmer.pk}/me.jpg')]

        out = StringIO()
        call_command('convert_photos_to_webp', '--dry-run', stdout=out)
        self.assertEqual(out.getvalue().count('would convert'), 2)
        self.assertTrue(all(os.path.exists(path) for path in old))

        with self.captureOnCommitCallbacks(execute=True):
            call_command('convert_photos_to_webp', stdout=StringIO())
        photo.refresh_from_db()
        farmer.refresh_from_db()
        self.assertEqual((photo.image.name, farmer.photo.name), (f'listings/{listing.pk}/a.webp', f'profiles/{farmer.pk}/me.webp'))
        with Image.open(photo.image.path) as image:
            self.assertEqual((image.format, image.size), ('WEBP', (1280, 960)))
        with Image.open(farmer.photo.path) as image:
            self.assertEqual((image.format, image.size), ('WEBP', (400, 400)))
        self.assertFalse(any(os.path.exists(path) for path in old))

        out = StringIO()
        call_command('convert_photos_to_webp', stdout=out)  # nothing left to do
        self.assertIn('0 converted', out.getvalue())
