import logging

from django.conf import settings
from django.core.cache import cache
from django.db import connection
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

log = logging.getLogger(__name__)


def check(probe):
    try:
        probe()
        return 'ok'
    except Exception as error:  # report any failure as text instead of a 500
        log.error('Health check failed: %s', error)
        # Anyone can open this page: on the live site the details (host, user names) stay in the log.
        return f'error: {error}' if settings.DEBUG else 'error'


def ping_database():
    with connection.cursor() as cursor:
        cursor.execute('SELECT 1')


def ping_cache():
    cache.set('health', 'ok', 10)
    if cache.get('health') != 'ok':
        raise RuntimeError('value not read back')


@api_view(['GET'])
@permission_classes([AllowAny])
def health(request):
    """Confirms the API can reach PostgreSQL and Redis."""
    services = {'database': check(ping_database), 'cache': check(ping_cache)}
    healthy = all(state == 'ok' for state in services.values())
    return Response({'status': 'ok' if healthy else 'error', **services}, status=200 if healthy else 503)
