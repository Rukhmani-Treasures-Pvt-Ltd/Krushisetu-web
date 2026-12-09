"""Per-IP request limits for the sign-in endpoints (rates are in REST_FRAMEWORK settings).

The OTP module also limits each phone number; these stop one address from trying many numbers.
"""
from rest_framework.throttling import ScopedRateThrottle


class IpScopedThrottle(ScopedRateThrottle):
    """ScopedRateThrottle keyed by IP address even for signed-in users."""

    def get_cache_key(self, request, view):
        return self.cache_format % {'scope': self.scope, 'ident': self.get_ident(request)}
