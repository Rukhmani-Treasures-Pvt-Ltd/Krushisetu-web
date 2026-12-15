from django.urls import path

from . import views

app_name = 'adminpanel'

urlpatterns = [
    path('stats/', views.StatsView.as_view(), name='stats'),
    path('search/', views.SearchView.as_view(), name='search'),
    path('activity/', views.ActivityListView.as_view(), name='activity'),
    path('users/', views.UserListView.as_view(), name='users'),
    path('users/<int:pk>/', views.UserDetailView.as_view(), name='user'),
    path('users/<int:pk>/block/', views.BlockUserView.as_view(), name='user-block'),
    path('users/<int:pk>/credits/', views.UserCreditsView.as_view(), name='user-credits'),
    path('listings/', views.ListingListView.as_view(), name='listings'),
    path('listings/status/', views.ListingStatusView.as_view(), name='listing-status'),
    path('listings/<int:pk>/', views.ListingDetailView.as_view(), name='listing'),
    path('requirements/', views.RequirementListView.as_view(), name='requirements'),
    path('requirements/status/', views.RequirementStatusView.as_view(), name='requirement-status'),
    path('requirements/<int:pk>/', views.RequirementDetailView.as_view(), name='requirement'),
    path('unlocks/', views.UnlockListView.as_view(), name='unlocks'),
    path('search-gaps/', views.SearchGapListView.as_view(), name='search-gaps'),
    path('credits/', views.CreditListView.as_view(), name='credits'),
    path('plans/', views.PlansView.as_view(), name='plans'),
    path('staff/', views.StaffListView.as_view(), name='staff'),
    path('staff/<int:pk>/', views.StaffDetailView.as_view(), name='staff-member'),
]
