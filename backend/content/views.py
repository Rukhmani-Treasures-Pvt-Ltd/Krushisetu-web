"""Content API: blog posts and FAQs.

/api/content/...           anyone (guests too): published posts, active FAQs, FAQ search and votes
/api/admin/content/...     staff: write, publish and remove them (registered in adminpanel/urls.py)
"""
from django.core.cache import cache
from django.db.models import F
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status
from rest_framework.pagination import PageNumberPagination
from rest_framework.parsers import MultiPartParser
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from accounts.throttles import IpScopedThrottle
from accounts.views import IsStaffMember, error
from core.photos import PhotoError, process_photo

from . import search
from .models import Article, Faq
from .serializers import (
    AdminArticleSerializer,
    AdminFaqSerializer,
    ArticleCardSerializer,
    ArticleSerializer,
    ArticleWriteSerializer,
    FaqSerializer,
    FaqWriteSerializer,
    VoteSerializer,
)

VIEW_SECONDS = 24 * 3600   # one view per reader per post per day
COVER_SIDE = 1600
RELATED = 3


class PostPagination(PageNumberPagination):
    page_size = 12
    page_size_query_param = 'pageSize'
    max_page_size = 50


def viewer(request):
    """Who is reading: the account, or the IP address for guests."""
    if request.user.is_authenticated:
        return f'u{request.user.pk}'
    # Not REMOTE_ADDR: behind the live site's web server that is the same address for everyone.
    return IpScopedThrottle().get_ident(request)


# ---------- public ----------

class ArticleListView(APIView):
    """GET ?category= &language= &page= : published posts, newest first."""

    permission_classes = [AllowAny]

    def get(self, request):
        posts = Article.live()
        category = request.query_params.get('category')
        if category in Article.Category.values:
            posts = posts.filter(category=category)
        language = request.query_params.get('language')
        if language in ('en', 'hi', 'mr'):
            posts = posts.filter(language=language)
        paginator = PostPagination()
        page = paginator.paginate_queryset(posts, request, view=self)
        return paginator.get_paginated_response(ArticleCardSerializer(page, many=True, context={'request': request}).data)


class ArticleDetailView(APIView):
    """GET: one published post by its slug, plus up to 3 more from the same category.
    Counts a view once per reader per day."""

    permission_classes = [AllowAny]

    def get(self, request, slug):
        post = get_object_or_404(Article.live(), slug=slug)
        if cache.add(f'article-view:{post.pk}:{viewer(request)}', 1, VIEW_SECONDS):
            Article.objects.filter(pk=post.pk).update(views=F('views') + 1)
        related = Article.live().filter(category=post.category).exclude(pk=post.pk)[:RELATED]
        context = {'request': request}
        return Response({**ArticleSerializer(post, context=context).data,
                         'related': ArticleCardSerializer(related, many=True, context=context).data})


class FaqListView(APIView):
    """GET ?category= : active FAQs in order. GET ?q= : the best matches for a question (search.rank)."""

    permission_classes = [AllowAny]

    def get(self, request):
        faqs = Faq.in_order(Faq.objects.filter(active=True))
        category = request.query_params.get('category')
        if category in Faq.Category.values:
            faqs = faqs.filter(category=category)
        query = request.query_params.get('q', '').strip()[:200]
        if query:
            ranked = search.rank(query, list(faqs), limit=5)
            return Response({'results': [{**FaqSerializer(faq).data, 'score': score} for faq, score in ranked]})
        return Response({'results': FaqSerializer(faqs[:300], many=True).data})


class FaqVoteView(APIView):
    """POST {helpful}: "Was this helpful?" (the website asks once per FAQ per browser)."""

    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'faq_vote'

    def post(self, request, pk):
        faq = get_object_or_404(Faq, pk=pk, active=True)
        data = VoteSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        field = 'helpful_yes' if data.validated_data['helpful'] else 'helpful_no'
        Faq.objects.filter(pk=faq.pk).update(**{field: F(field) + 1})
        return Response({'ok': True})


# ---------- staff ----------

def admin_list(view, request, rows, serializer):
    from adminpanel.views import AdminPagination

    paginator = AdminPagination()
    page = paginator.paginate_queryset(rows, request, view=view)
    return paginator.get_paginated_response(serializer(page, many=True, context={'request': request}).data)


class AdminArticleListView(APIView):
    """GET: every post (drafts and scheduled too), last changed first. POST: write a new one."""

    permission_classes = [IsStaffMember]

    def get(self, request):
        return admin_list(self, request, Article.objects.order_by('-updated_at', '-id'), AdminArticleSerializer)

    def post(self, request):
        data = ArticleWriteSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        post = data.save_to(Article(created_at=timezone.now()), request.user)
        return Response(AdminArticleSerializer(post, context={'request': request}).data, status=status.HTTP_201_CREATED)


class AdminArticleDetailView(APIView):
    """GET, PATCH (any fields; e.g. {status: 'draft'} to unpublish), DELETE."""

    permission_classes = [IsStaffMember]

    def get(self, request, pk):
        return Response(AdminArticleSerializer(get_object_or_404(Article, pk=pk), context={'request': request}).data)

    def patch(self, request, pk):
        post = get_object_or_404(Article, pk=pk)
        data = ArticleWriteSerializer(post, data=request.data, partial=True)
        data.is_valid(raise_exception=True)
        data.save_to(post, request.user)
        return Response(AdminArticleSerializer(post, context={'request': request}).data)

    def delete(self, request, pk):
        post = get_object_or_404(Article, pk=pk)
        post.cover.delete(save=False)
        post.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class AdminArticleCoverView(APIView):
    """POST multipart `image`: set the cover (checked and resized like listing photos). DELETE: remove it."""

    permission_classes = [IsStaffMember]
    parser_classes = [MultiPartParser]

    def post(self, request, pk):
        post = get_object_or_404(Article, pk=pk)
        upload = request.FILES.get('image')
        if upload is None:
            return error('photo_missing', 'Choose an image.')
        try:
            image = process_photo(upload, max_side=COVER_SIDE)
        except PhotoError as e:
            return error(e.code, e.message)
        old = post.cover.name
        post.cover.save(image.name, image, save=False)
        post.updated_at = timezone.now()
        post.save(update_fields=['cover', 'updated_at'])
        if old:
            post.cover.storage.delete(old)
        return Response(AdminArticleSerializer(post, context={'request': request}).data)

    def delete(self, request, pk):
        post = get_object_or_404(Article, pk=pk)
        post.cover.delete(save=False)
        post.cover = ''
        post.save(update_fields=['cover'])
        return Response(AdminArticleSerializer(post, context={'request': request}).data)


class AdminFaqListView(APIView):
    """GET: every FAQ (hidden ones too) with its helpful votes. POST: add one."""

    permission_classes = [IsStaffMember]

    def get(self, request):
        return admin_list(self, request, Faq.in_order(), AdminFaqSerializer)

    def post(self, request):
        data = FaqWriteSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        faq = data.save_to(Faq(created_at=timezone.now()), request.user)
        return Response(AdminFaqSerializer(faq).data, status=status.HTTP_201_CREATED)


class AdminFaqDetailView(APIView):
    """GET, PATCH (any fields), DELETE."""

    permission_classes = [IsStaffMember]

    def get(self, request, pk):
        return Response(AdminFaqSerializer(get_object_or_404(Faq, pk=pk)).data)

    def patch(self, request, pk):
        faq = get_object_or_404(Faq, pk=pk)
        data = FaqWriteSerializer(faq, data=request.data, partial=True)
        data.is_valid(raise_exception=True)
        data.save_to(faq, request.user)
        return Response(AdminFaqSerializer(faq).data)

    def delete(self, request, pk):
        get_object_or_404(Faq, pk=pk).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)
