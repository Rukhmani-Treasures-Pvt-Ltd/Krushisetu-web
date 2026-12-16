from django.contrib import admin

from .models import Article, Faq


@admin.register(Article)
class ArticleAdmin(admin.ModelAdmin):
    list_display = ['title', 'category', 'language', 'status', 'publish_date', 'views', 'updated_at']
    list_filter = ['status', 'category', 'language']
    search_fields = ['title', 'slug', 'body']
    prepopulated_fields = {'slug': ['title']}


@admin.register(Faq)
class FaqAdmin(admin.ModelAdmin):
    list_display = ['question', 'category', 'active', 'position', 'helpful_yes', 'helpful_no']
    list_filter = ['active', 'category']
    search_fields = ['question', 'answer', 'question_hi', 'question_mr']
