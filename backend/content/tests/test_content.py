"""Blog posts and FAQs (content/views.py, content/search.py)."""
import shutil
import tempfile
from datetime import timedelta
from io import BytesIO
from pathlib import Path

from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from django.urls import reverse
from django.utils import timezone
from PIL import Image
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import RefreshToken

from accounts.models import User
from content import search
from content.models import Article, Faq

STRONG = 'Kh3t!-Mandi-2026'
MEDIA = tempfile.mkdtemp()


def day(n):
    return timezone.localdate() + timedelta(days=n)


def jpeg(width=2400, height=1200):
    out = BytesIO()
    Image.new('RGB', (width, height), 'green').save(out, 'JPEG')
    return SimpleUploadedFile('cover.jpg', out.getvalue(), content_type='image/jpeg')


@override_settings(MEDIA_ROOT=MEDIA, CACHES={'default': {'BACKEND': 'django.core.cache.backends.locmem.LocMemCache'}})
class ContentTests(TestCase):
    @classmethod
    def tearDownClass(cls):
        super().tearDownClass()
        shutil.rmtree(MEDIA, ignore_errors=True)

    def setUp(self):
        cache.clear()
        self.client = APIClient()
        self.staff = User.objects.create_user(phone='+919800000301', password=STRONG, role='staff', name='Meera', email='m@example.com')
        self.farmer = User.objects.create_user(phone='+919876500301', role='farmer', name='Ramesh', state='Maharashtra', district='Nashik')

    def login(self, user):
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {RefreshToken.for_user(user).access_token}')

    def guest(self):
        self.client.credentials()

    def post(self, title, status='published', date=None, category='tips', language='en', slug=''):
        return Article.objects.create(title=title, slug=slug or title.lower().replace(' ', '-'), body='Some words ' * 300,
                                      category=category, language=language, status=status, publish_date=date)

    def write(self, **fields):
        self.login(self.staff)
        body = {'title': 'Onion prices this week', 'content': '## Prices\n\nUp by **10%**.', 'category': 'market', 'status': 'draft'}
        return self.client.post(reverse('adminpanel:articles'), {**body, **fields}, format='json')

    # ---------- blog: public ----------

    def test_only_live_posts_are_public_newest_first(self):
        old = self.post('Old tip', date=day(-10))
        new = self.post('New tip', date=day(0), category='market', language='hi')
        self.post('Draft tip', status='draft', date=day(-1))
        self.post('Tomorrow tip', date=day(1))  # scheduled
        rows = self.client.get(reverse('content:articles')).data['results']
        self.assertEqual([r['slug'] for r in rows], [new.slug, old.slug])
        self.assertEqual(rows[0]['readMinutes'], 3)  # 600 words
        self.assertEqual([r['slug'] for r in self.client.get(reverse('content:articles'), {'category': 'tips'}).data['results']], [old.slug])
        self.assertEqual([r['slug'] for r in self.client.get(reverse('content:articles'), {'language': 'hi'}).data['results']], [new.slug])
        self.assertEqual(self.client.get(reverse('content:article', args=['draft-tip'])).status_code, 404)
        self.assertEqual(self.client.get(reverse('content:article', args=['tomorrow-tip'])).status_code, 404)

    def test_a_post_counts_one_view_per_reader_per_day_and_shows_related(self):
        post = self.post('Drip irrigation', date=day(-1))
        for i in range(4):
            self.post(f'Related {i}', date=day(-2 - i))
        self.post('Other topic', date=day(-1), category='market')
        url = reverse('content:article', args=[post.slug])
        data = self.client.get(url).data
        self.client.get(url)
        self.assertEqual(len(data['related']), 3)
        self.assertNotIn('Other topic', [r['title'] for r in data['related']])
        self.login(self.farmer)
        self.client.get(url)
        post.refresh_from_db()
        self.assertEqual(post.views, 2)  # the guest twice = 1, the farmer = 1

    def test_guests_behind_the_web_server_are_counted_separately(self):
        post = self.post('Drip irrigation', date=day(-1))
        for visitor in ('203.0.113.5', '203.0.113.6', '203.0.113.5'):
            self.client.get(reverse('content:article', args=[post.slug]), HTTP_X_FORWARDED_FOR=visitor)
        post.refresh_from_db()
        self.assertEqual(post.views, 2)

    # ---------- blog: staff ----------

    def test_staff_write_posts_with_free_slugs_and_publish_rules(self):
        first = self.write().data
        self.assertEqual((first['slug'], first['status'], first['publishedAt'], first['updatedBy']), ('onion-prices-this-week', 'draft', None, 'Meera'))
        second = self.write(status='published').data
        self.assertEqual((second['slug'], second['status'], second['publishedAt']), ('onion-prices-this-week-2', 'published', str(day(0))))
        self.assertEqual(self.write(title='प्याज के भाव').data['slug'], 'post')
        scheduled = self.write(title='Kharif sowing', status='scheduled', publishedAt=str(day(5))).data
        self.assertEqual(scheduled['status'], 'scheduled')
        self.assertEqual(self.client.get(reverse('content:article', args=[scheduled['slug']])).status_code, 404)
        self.assertIn('publishedAt', self.write(status='scheduled', publishedAt=str(day(0))).data)
        self.assertEqual(self.write(slug='onion-prices-this-week').data['slug'], ['Another post already uses this address.'])
        self.assertIn('slug', self.write(slug='Onion Prices!').data)
        self.assertEqual(self.write(title='').status_code, 400)

    def test_patch_can_unpublish_and_publish_again(self):
        post = self.write(status='published').data
        url = reverse('adminpanel:article', args=[post['id']])
        data = self.client.patch(url, {'status': 'draft'}, format='json').data
        self.assertEqual((data['status'], data['title']), ('draft', 'Onion prices this week'))
        self.assertEqual(self.client.get(reverse('content:article', args=[post['slug']])).status_code, 404)
        self.login(self.staff)
        self.assertEqual(self.client.patch(url, {'status': 'published'}, format='json').data['status'], 'published')
        self.assertEqual(self.client.get(reverse('content:article', args=[post['slug']])).status_code, 200)

    def test_cover_is_resized_replaced_and_removed_with_the_post(self):
        post = self.write().data
        url = reverse('adminpanel:article-cover', args=[post['id']])
        data = self.client.post(url, {'image': jpeg()}, format='multipart').data
        first = Article.objects.get(pk=post['id']).cover
        self.assertTrue(data['image'].endswith('.webp'))
        self.assertEqual(Image.open(first.path).size, (1600, 800))
        self.client.post(url, {'image': jpeg(800, 400)}, format='multipart')
        self.assertFalse(Path(first.path).exists())  # the old file is deleted
        bad = self.client.post(url, {'image': SimpleUploadedFile('x.jpg', b'not an image', content_type='image/jpeg')}, format='multipart')
        self.assertEqual((bad.status_code, bad.data['code']), (400, 'photo_invalid'))
        path = Article.objects.get(pk=post['id']).cover.path
        self.assertEqual(self.client.delete(reverse('adminpanel:article', args=[post['id']])).status_code, 204)
        self.assertFalse(Path(path).exists())

    def test_only_staff_can_write(self):
        self.login(self.farmer)
        self.assertEqual(self.client.get(reverse('adminpanel:articles')).status_code, 403)
        self.assertEqual(self.client.post(reverse('adminpanel:faqs'), {}, format='json').status_code, 403)
        self.guest()
        self.assertEqual(self.client.get(reverse('adminpanel:faqs')).status_code, 401)

    # ---------- FAQs ----------

    def faq(self, question, answer, category='general', position=0, active=True, **more):
        return Faq.objects.create(question=question, answer=answer, category=category, position=position, active=active, **more)

    def test_public_faqs_are_active_in_order_with_complete_translations(self):
        b = self.faq('How do I buy contact credits?', 'Open Plans and pick a pack.', category='buyers')
        a2 = self.faq('Is KrushiSetu free?', 'Listing crops is free.', position=2, question_hi='क्या KrushiSetu मुफ़्त है?', answer_hi='फसल लिस्ट करना मुफ़्त है।')
        a1 = self.faq('What is KrushiSetu?', 'A market for farmers and buyers.', position=1, question_mr='KrushiSetu म्हणजे काय?')
        self.faq('Old question', 'Hidden.', active=False)
        rows = self.client.get(reverse('content:faqs')).data['results']
        self.assertEqual([r['id'] for r in rows], [a1.pk, a2.pk, b.pk])  # general before buyers, then position
        self.assertEqual(set(rows[1]['text']), {'en', 'hi'})
        self.assertEqual(set(rows[0]['text']), {'en'})  # Marathi question without an answer is not shown

    def test_staff_faq_translation_needs_both_halves_and_patch_works(self):
        self.login(self.staff)
        url = reverse('adminpanel:faqs')
        body = {'category': 'farmers', 'question': 'How do I boost a listing?', 'answer': 'Open My listings and tap Boost.'}
        self.assertEqual(self.client.post(url, {**body, 'questionHi': 'बूस्ट कैसे करें?'}, format='json').data['answerHi'][0],
                         'Write both the question and the answer in this language, or neither.')
        faq = self.client.post(url, body, format='json').data
        self.assertEqual((faq['status'], faq['updatedBy']), ('active', 'Meera'))
        data = self.client.patch(reverse('adminpanel:faq', args=[faq['id']]), {'status': 'inactive'}, format='json').data
        self.assertEqual((data['status'], data['question']), ('inactive', 'How do I boost a listing?'))
        self.assertEqual(self.client.get(reverse('content:faqs')).data['results'], [])

    def test_search_ranks_answers_for_a_question_in_any_language(self):
        boost = self.faq('How do I boost my listing?', 'Open My listings and tap Boost to show it first.', category='farmers',
                         question_hi='मैं अपनी लिस्टिंग को बूस्ट कैसे करूँ?', answer_hi='मेरी लिस्टिंग खोलें और बूस्ट दबाएँ।')
        credits = self.faq('How do contact credits work?', 'One credit shows one farmer number for 15 days.', category='payments')
        sign_in = self.faq('I did not get the OTP', 'Wait a minute and ask for a new code.', category='account')
        hits = lambda q: [faq.pk for faq, _ in search.rank(q, list(Faq.objects.all()))]
        self.assertEqual(hits('how can I boost listings'), [boost.pk])  # "listings" ~ "listing"
        self.assertEqual(hits('बूस्ट कैसे करें'), [boost.pk])
        self.assertEqual(hits('credits for a farmer number')[0], credits.pk)
        self.assertEqual(hits('otp not coming'), [sign_in.pk])
        self.assertEqual(hits('how do I'), [])  # only common words
        self.assertEqual(hits('weather tomorrow'), [])
        response = self.client.get(reverse('content:faqs'), {'q': 'boost my listing'}).data['results']
        self.assertEqual((response[0]['id'], response[0]['score']), (boost.pk, 1.0))

    def test_was_this_helpful_votes(self):
        faq = self.faq('What is KrushiSetu?', 'A market.')
        url = reverse('content:faq-vote', args=[faq.pk])
        self.client.post(url, {'helpful': True}, format='json')
        self.client.post(url, {'helpful': True}, format='json')
        self.client.post(url, {'helpful': False}, format='json')
        faq.refresh_from_db()
        self.assertEqual((faq.helpful_yes, faq.helpful_no), (2, 1))
        self.assertEqual(self.client.post(url, {}, format='json').status_code, 400)
        hidden = self.faq('Hidden', 'No.', active=False)
        self.assertEqual(self.client.post(reverse('content:faq-vote', args=[hidden.pk]), {'helpful': True}, format='json').status_code, 404)
