from django.urls import path

from . import views

app_name = 'content'

urlpatterns = [
    path('articles/', views.ArticleListView.as_view(), name='articles'),
    path('articles/<slug:slug>/', views.ArticleDetailView.as_view(), name='article'),
    path('faqs/', views.FaqListView.as_view(), name='faqs'),
    path('faqs/<int:pk>/vote/', views.FaqVoteView.as_view(), name='faq-vote'),
]
