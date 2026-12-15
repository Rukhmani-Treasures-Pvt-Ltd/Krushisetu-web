from django.urls import path

from . import views

app_name = 'listings'

urlpatterns = [
    path('', views.ListingListCreateView.as_view(), name='list'),
    path('mine/', views.MyListingsView.as_view(), name='mine'),
    path('price-hint/', views.PriceHintView.as_view(), name='price-hint'),
    path('sponsored/', views.SponsoredListingsView.as_view(), name='sponsored'),
    path('suggest/', views.SuggestView.as_view(), name='suggest'),
    path('<int:pk>/', views.ListingDetailView.as_view(), name='detail'),
    path('<int:pk>/view/', views.ListingViewView.as_view(), name='view'),
    path('<int:pk>/boost/', views.BoostView.as_view(), name='boost'),
    path('<int:pk>/boost-preview/', views.BoostPreviewView.as_view(), name='boost-preview'),
    path('<int:pk>/boost-report/', views.BoostReportView.as_view(), name='boost-report'),
    path('<int:pk>/buyers/', views.ListingBuyersView.as_view(), name='buyers'),
]
