from django.urls import path
from rest_framework_simplejwt.views import TokenBlacklistView, TokenRefreshView

from . import views

app_name = 'accounts'

urlpatterns = [
    path('otp/send/', views.OtpSendView.as_view(), name='otp-send'),
    path('otp/verify/', views.OtpVerifyView.as_view(), name='otp-verify'),
    path('signup/', views.SignupView.as_view(), name='signup'),
    path('me/', views.MeView.as_view(), name='me'),
    path('me/photo/', views.MePhotoView.as_view(), name='me-photo'),
    path('admin/login/', views.AdminLoginView.as_view(), name='admin-login'),
    path('admin/me/', views.AdminMeView.as_view(), name='admin-me'),
    # POST {refresh} -> {access, refresh}. The old refresh token stops working (rotation).
    path('token/refresh/', TokenRefreshView.as_view(), name='token-refresh'),
    # POST {refresh} -> logs out: the refresh token is blacklisted.
    path('logout/', TokenBlacklistView.as_view(), name='logout'),
]
