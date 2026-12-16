from .track import mark_active


class ActiveDayMiddleware:
    """After each successful API request by a signed-in farmer or buyer, records the day as active.

    The API signs users in with a token inside the view (Django REST framework), and DRF puts that
    user on the request, so it is read after the view has run."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        response = self.get_response(request)
        if request.path.startswith('/api/') and response.status_code < 400:
            user = getattr(request, 'user', None)
            if user is not None and user.is_authenticated:
                mark_active(user)
        return response
