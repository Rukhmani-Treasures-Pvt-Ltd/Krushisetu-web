from django.urls import path

from . import views

app_name = 'requirements'

urlpatterns = [
    path('', views.RequirementListView.as_view(), name='list'),
    path('mine/', views.MyRequirementsView.as_view(), name='mine'),
    path('offers/', views.MyOffersView.as_view(), name='my-offers'),
    path('<int:pk>/', views.RequirementDetailView.as_view(), name='detail'),
    path('<int:pk>/offer/', views.OfferView.as_view(), name='offer'),
    path('<int:pk>/offers/<int:offer_id>/unlock/', views.OfferUnlockView.as_view(), name='offer-unlock'),
]
