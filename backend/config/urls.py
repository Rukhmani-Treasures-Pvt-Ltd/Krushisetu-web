from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.urls import include, path

from buyers.views import UnlockView
from core.views import health

urlpatterns = [
    path('api/health/', health, name='health'),
    path('api/auth/', include('accounts.urls')),
    path('api/listings/<int:pk>/unlock/', UnlockView.as_view(), name='listing-unlock'),
    path('api/listings/', include('listings.urls')),
    path('api/buyer/', include('buyers.urls')),
    path('api/requirements/', include('requirements.urls')),
    path('api/places/', include('places.urls')),
    path('api/notifications/', include('notifications.urls')),
    path('api/support/', include('support.urls')),
    path('api/content/', include('content.urls')),
    path('api/payments/', include('payments.urls')),
    path('api/admin/', include('adminpanel.urls')),
]

if settings.DJANGO_ADMIN_URL:
    # Off on the live site unless DJANGO_ADMIN_URL is set (config/settings.py).
    urlpatterns.append(path(settings.DJANGO_ADMIN_URL, admin.site.urls))

if settings.DEBUG:
    # Uploaded photos. In production the web server or cloud storage serves these instead.
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
