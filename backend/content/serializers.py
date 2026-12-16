from math import ceil

from django.utils import timezone
from django.utils.text import slugify
from rest_framework import serializers

from accounts.serializers import TrimmedChar

from .models import LANGUAGES, Article, Faq

BODY_MAX = 20000


def cover_url(article, context):
    if not article.cover:
        return None
    request = context.get('request')
    return request.build_absolute_uri(article.cover.url) if request else article.cover.url


def read_minutes(body):
    return max(1, ceil(len(body.split()) / 200))


def free_slug(text, exclude_pk=None):
    """`text` as a URL slug that no other post uses: onion-prices, onion-prices-2, ..."""
    base = (slugify(text)[:150].strip('-') or 'post')
    taken = set(Article.objects.filter(slug__startswith=base).exclude(pk=exclude_pk).values_list('slug', flat=True))
    slug, n = base, 2
    while slug in taken:
        slug, n = f'{base}-{n}', n + 1
    return slug


# ---------- public ----------

class ArticleCardSerializer(serializers.ModelSerializer):
    publishDate = serializers.DateField(source='publish_date')
    cover = serializers.SerializerMethodField()
    readMinutes = serializers.SerializerMethodField()

    class Meta:
        model = Article
        fields = ['id', 'slug', 'title', 'excerpt', 'category', 'language', 'cover', 'author', 'publishDate', 'readMinutes']
        read_only_fields = fields

    def get_cover(self, article):
        return cover_url(article, self.context)

    def get_readMinutes(self, article):
        return read_minutes(article.body)


class ArticleSerializer(ArticleCardSerializer):
    class Meta(ArticleCardSerializer.Meta):
        fields = ArticleCardSerializer.Meta.fields + ['body']
        read_only_fields = fields


class FaqSerializer(serializers.ModelSerializer):
    """`text` has English and each translated language: {en: {question, answer}, hi: {...}}."""

    text = serializers.SerializerMethodField()

    class Meta:
        model = Faq
        fields = ['id', 'category', 'text']
        read_only_fields = fields

    def get_text(self, faq):
        return {code: {'question': q, 'answer': a} for code, (q, a) in faq.texts().items()}


class VoteSerializer(serializers.Serializer):
    helpful = serializers.BooleanField()


# ---------- staff ----------

class AdminArticleSerializer(serializers.ModelSerializer):
    content = serializers.CharField(source='body')
    status = serializers.CharField(source='shown_status')
    publishedAt = serializers.DateField(source='publish_date')
    image = serializers.SerializerMethodField()
    createdAt = serializers.DateTimeField(source='created_at')
    updatedAt = serializers.DateTimeField(source='updated_at')
    updatedBy = serializers.CharField(source='updated_by_name')

    class Meta:
        model = Article
        fields = ['id', 'title', 'slug', 'excerpt', 'content', 'category', 'language', 'status', 'publishedAt', 'author', 'image',
                  'views', 'createdAt', 'updatedAt', 'updatedBy']
        read_only_fields = fields

    def get_image(self, article):
        return cover_url(article, self.context)


class ArticleWriteSerializer(serializers.Serializer):
    """status 'scheduled' = published with a future date. Published without a date = today."""

    title = TrimmedChar(min_length=3, max_length=150)
    slug = serializers.CharField(max_length=150, required=False, allow_blank=True)
    excerpt = TrimmedChar(max_length=200, required=False, allow_blank=True, default='')
    content = TrimmedChar(min_length=1, max_length=BODY_MAX)
    category = serializers.ChoiceField(choices=Article.Category.choices)
    language = serializers.ChoiceField(choices=LANGUAGES, default='en')
    status = serializers.ChoiceField(choices=['draft', 'published', 'scheduled'], default='draft')
    publishedAt = serializers.DateField(required=False, allow_null=True)
    author = TrimmedChar(max_length=80, required=False, allow_blank=True, default='')

    def validate_slug(self, value):
        value = value.strip()
        if value and slugify(value) != value:
            raise serializers.ValidationError('Use small English letters, numbers and dashes only.')
        return value

    def validate(self, data):
        article = self.instance
        today = timezone.localdate()
        day = data.get('publishedAt', article.publish_date if article else None)
        status = data.get('status', article.shown_status if article else 'draft')
        if status == 'scheduled':
            if not day or day <= today:
                raise serializers.ValidationError({'publishedAt': 'Pick a date after today for a scheduled post.'})
            status = Article.Status.PUBLISHED
        elif status == 'published' and (not day or day > today):
            day = today  # "Publish" means now
        data['status'], data['publishedAt'] = status, day
        slug = data.get('slug')
        if slug and Article.objects.filter(slug=slug).exclude(pk=article.pk if article else None).exists():
            raise serializers.ValidationError({'slug': 'Another post already uses this address.'})
        return data

    def save_to(self, article, user):
        """Writes the given fields (a PATCH may send only some) and saves."""
        d = self.validated_data
        for key, attr in [('title', 'title'), ('excerpt', 'excerpt'), ('content', 'body'), ('category', 'category'),
                          ('language', 'language'), ('author', 'author'), ('status', 'status'), ('publishedAt', 'publish_date')]:
            if key in d:
                setattr(article, attr, d[key])
        article.slug = d.get('slug') or article.slug or free_slug(article.title, article.pk)
        article.updated_at, article.updated_by, article.updated_by_name = timezone.now(), user, (user.name or user.email)[:80]
        article.save()
        return article


class AdminFaqSerializer(serializers.ModelSerializer):
    status = serializers.SerializerMethodField()
    questionHi = serializers.CharField(source='question_hi')
    answerHi = serializers.CharField(source='answer_hi')
    questionMr = serializers.CharField(source='question_mr')
    answerMr = serializers.CharField(source='answer_mr')
    helpfulYes = serializers.IntegerField(source='helpful_yes')
    helpfulNo = serializers.IntegerField(source='helpful_no')
    createdAt = serializers.DateTimeField(source='created_at')
    updatedAt = serializers.DateTimeField(source='updated_at')
    updatedBy = serializers.CharField(source='updated_by_name')

    class Meta:
        model = Faq
        fields = ['id', 'category', 'question', 'answer', 'questionHi', 'answerHi', 'questionMr', 'answerMr', 'status', 'position',
                  'helpfulYes', 'helpfulNo', 'createdAt', 'updatedAt', 'updatedBy']
        read_only_fields = fields

    def get_status(self, faq):
        return 'active' if faq.active else 'inactive'


class FaqWriteSerializer(serializers.Serializer):
    category = serializers.ChoiceField(choices=Faq.Category.choices)
    question = TrimmedChar(min_length=5, max_length=200)
    answer = TrimmedChar(min_length=5, max_length=3000)
    questionHi = TrimmedChar(max_length=200, required=False, allow_blank=True, default='')
    answerHi = TrimmedChar(max_length=3000, required=False, allow_blank=True, default='')
    questionMr = TrimmedChar(max_length=200, required=False, allow_blank=True, default='')
    answerMr = TrimmedChar(max_length=3000, required=False, allow_blank=True, default='')
    status = serializers.ChoiceField(choices=['active', 'inactive'], default='active')
    position = serializers.IntegerField(min_value=0, max_value=9999, default=0)

    def validate(self, data):
        faq = self.instance
        for code in ('Hi', 'Mr'):
            q = data.get(f'question{code}', getattr(faq, f'question_{code.lower()}', ''))
            a = data.get(f'answer{code}', getattr(faq, f'answer_{code.lower()}', ''))
            if bool(q) != bool(a):  # a translation needs both halves
                missing = f'answer{code}' if q else f'question{code}'
                raise serializers.ValidationError({missing: 'Write both the question and the answer in this language, or neither.'})
        return data

    def save_to(self, faq, user):
        d = self.validated_data
        for key, attr in [('category', 'category'), ('question', 'question'), ('answer', 'answer'), ('questionHi', 'question_hi'),
                          ('answerHi', 'answer_hi'), ('questionMr', 'question_mr'), ('answerMr', 'answer_mr'), ('position', 'position')]:
            if key in d:
                setattr(faq, attr, d[key])
        if 'status' in d:
            faq.active = d['status'] == 'active'
        faq.updated_at, faq.updated_by, faq.updated_by_name = timezone.now(), user, (user.name or user.email)[:80]
        faq.save()
        return faq
