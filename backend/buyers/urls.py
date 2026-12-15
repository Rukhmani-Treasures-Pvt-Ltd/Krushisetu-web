from django.urls import path

from . import views

app_name = 'buyers'

urlpatterns = [
    path('packs/', views.PacksView.as_view(), name='packs'),
    path('packs/<slug:pack_id>/buy/', views.BuyPackView.as_view(), name='buy-pack'),
    path('contacts/', views.ContactsView.as_view(), name='contacts'),
    path('saved/', views.SavedView.as_view(), name='saved'),
    path('saved/<int:pk>/', views.SavedItemView.as_view(), name='saved-item'),
    path('interests/', views.InterestsView.as_view(), name='interests'),
    path('recommendations/', views.RecommendationsView.as_view(), name='recommendations'),
]
