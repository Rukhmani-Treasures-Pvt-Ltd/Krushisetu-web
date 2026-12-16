from django.conf import settings
from django.core.checks import Warning, register


@register()
def payment_gateway(app_configs, **kwargs):
    """Warns when the site would give credits and boosts away: the simulator, or Razorpay without keys."""
    problems = []
    if settings.PAYMENT_GATEWAY == 'simulator' and not settings.DEBUG:
        problems.append(Warning(
            'PAYMENT_GATEWAY is "simulator" with DEBUG off: buyers and farmers get credits and boosts without paying.',
            hint='Set PAYMENT_GATEWAY=razorpay and the Razorpay keys in .env before going live.', id='payments.W001',
        ))
    if settings.PAYMENT_GATEWAY == 'razorpay' and not (settings.RAZORPAY_KEY_ID and settings.RAZORPAY_KEY_SECRET):
        problems.append(Warning(
            'PAYMENT_GATEWAY is "razorpay" but RAZORPAY_KEY_ID or RAZORPAY_KEY_SECRET is empty: nobody can pay.',
            hint='Add the keys from the Razorpay dashboard to .env.', id='payments.W002',
        ))
    if settings.PAYMENT_GATEWAY not in ('simulator', 'razorpay'):
        problems.append(Warning(f'Unknown PAYMENT_GATEWAY "{settings.PAYMENT_GATEWAY}".', hint='Use simulator or razorpay.', id='payments.W003'))
    return problems
