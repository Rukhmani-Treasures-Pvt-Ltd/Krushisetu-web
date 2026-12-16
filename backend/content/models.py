"""Blog posts and FAQs that farmers and buyers read on the website (docs/Content-Module.md).

Staff write them in the admin panel. A post is written in one language; an FAQ has an English
question and answer, and optional Hindi and Marathi versions (the website falls back to English).
"""
from django.conf import settings
from django.db import models
from django.utils import timezone

LANGUAGES = [('en', 'English'), ('hi', 'Hindi'), ('mr', 'Marathi')]


class Article(models.Model):
    class Category(models.TextChoices):
        CROP_GUIDE = 'crop_guide', 'Crop guide'
        MARKET = 'market', 'Market insights'
        TIPS = 'tips', 'Farming tips'
        GOVERNMENT = 'government', 'Government schemes'
        PLATFORM = 'platform', 'KrushiSetu updates'

    class Status(models.TextChoices):
        DRAFT = 'draft', 'Draft'
        PUBLISHED = 'published', 'Published'  # visible from publish_date (a future date = scheduled)

    title = models.CharField(max_length=150)
    slug = models.SlugField(max_length=160, unique=True)
    excerpt = models.CharField(max_length=200, blank=True)
    body = models.TextField(help_text='Markdown: ## headings, **bold**, *italic*, - lists, [links](url).')
    category = models.CharField(max_length=16, choices=Category.choices, default=Category.TIPS)
    language = models.CharField(max_length=2, choices=LANGUAGES, default='en')
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.DRAFT)
    publish_date = models.DateField(null=True, blank=True)
    cover = models.ImageField(upload_to='content/', blank=True)
    author = models.CharField(max_length=80, blank=True)
    views = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField(default=timezone.now)
    updated_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name='+')
    updated_by_name = models.CharField(max_length=80, blank=True)

    class Meta:
        ordering = ['-publish_date', '-id']
        indexes = [models.Index(fields=['status', '-publish_date'], name='article_live')]

    def __str__(self):
        return self.title

    @property
    def shown_status(self):
        """draft, scheduled (published with a future date) or published."""
        if self.status == self.Status.PUBLISHED and self.publish_date and self.publish_date > timezone.localdate():
            return 'scheduled'
        return self.status

    @classmethod
    def live(cls):
        return cls.objects.filter(status=cls.Status.PUBLISHED, publish_date__lte=timezone.localdate())


class Faq(models.Model):
    class Category(models.TextChoices):
        GENERAL = 'general', 'General'
        FARMERS = 'farmers', 'For farmers'
        BUYERS = 'buyers', 'For buyers'
        PAYMENTS = 'payments', 'Payments and credits'
        ACCOUNT = 'account', 'Account and sign-in'

    category = models.CharField(max_length=10, choices=Category.choices, default=Category.GENERAL)
    question = models.CharField(max_length=200)
    answer = models.TextField(max_length=3000)
    question_hi = models.CharField(max_length=200, blank=True)
    answer_hi = models.TextField(max_length=3000, blank=True)
    question_mr = models.CharField(max_length=200, blank=True)
    answer_mr = models.TextField(max_length=3000, blank=True)
    active = models.BooleanField(default=True)
    position = models.PositiveIntegerField(default=0, help_text='Lower numbers come first within a category.')
    helpful_yes = models.PositiveIntegerField(default=0)
    helpful_no = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField(default=timezone.now)
    updated_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name='+')
    updated_by_name = models.CharField(max_length=80, blank=True)

    class Meta:
        ordering = ['category', 'position', 'id']
        verbose_name = 'FAQ'

    def __str__(self):
        return self.question

    @classmethod
    def in_order(cls, rows=None):
        """Categories in the order above (General first), then position: not alphabetical."""
        rank = models.Case(*[models.When(category=code, then=i) for i, code in enumerate(cls.Category.values)],
                           default=99, output_field=models.IntegerField())
        return (cls.objects.all() if rows is None else rows).annotate(category_rank=rank).order_by('category_rank', 'position', 'id')

    def texts(self):
        """{language: (question, answer)} for the languages it is written in."""
        out = {'en': (self.question, self.answer)}
        for code in ('hi', 'mr'):
            q, a = getattr(self, f'question_{code}'), getattr(self, f'answer_{code}')
            if q and a:
                out[code] = (q, a)
        return out
