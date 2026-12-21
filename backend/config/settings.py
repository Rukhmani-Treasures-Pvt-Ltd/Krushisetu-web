"""
Django settings for the Krushisetu API.

Secrets and machine-specific values come from backend/.env (see .env.example).
"""

import os
import sys
from datetime import timedelta
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent

load_dotenv(BASE_DIR / '.env')


def env_list(name, default=''):
    return [item.strip() for item in os.environ.get(name, default).split(',') if item.strip()]


def env_bool(name, default):
    value = os.environ.get(name)
    return default if value is None else value.lower() in ('1', 'true', 'yes')


SECRET_KEY = os.environ['DJANGO_SECRET_KEY']
DEBUG = os.environ.get('DJANGO_DEBUG', 'False').lower() in ('1', 'true', 'yes')
ALLOWED_HOSTS = env_list('DJANGO_ALLOWED_HOSTS', 'localhost,127.0.0.1')
if DEBUG:
    # Development only: phones on the same Wi-Fi open the React app at this computer's network
    # address, and Vite passes their API calls on with that address as the host.
    import socket

    try:
        ALLOWED_HOSTS += [ip for ip in socket.gethostbyname_ex(socket.gethostname())[2] if not ip.startswith('127.')]
    except OSError:
        pass


# Application definition

INSTALLED_APPS = [
    'django.contrib.admin',
    'django.contrib.auth',
    'django.contrib.contenttypes',
    'django.contrib.sessions',
    'django.contrib.messages',
    'django.contrib.staticfiles',
    # Third party
    'rest_framework',
    'rest_framework_simplejwt.token_blacklist',
    'corsheaders',
    # Krushisetu
    'core',
    'accounts',
    'listings',
    'buyers',
    'adminpanel',
    'requirements',
    'places',
    'notifications',
    'support',
    'content',
    'analytics',
    'payments',
]

MIDDLEWARE = [
    'django.middleware.security.SecurityMiddleware',
    'django.contrib.sessions.middleware.SessionMiddleware',
    'corsheaders.middleware.CorsMiddleware',
    'django.middleware.common.CommonMiddleware',
    'django.middleware.csrf.CsrfViewMiddleware',
    'django.contrib.auth.middleware.AuthenticationMiddleware',
    'django.contrib.messages.middleware.MessageMiddleware',
    'django.middleware.clickjacking.XFrameOptionsMiddleware',
    # After each API request: records the day as active for a signed-in farmer or buyer (analytics).
    'analytics.middleware.ActiveDayMiddleware',
]

ROOT_URLCONF = 'config.urls'

TEMPLATES = [
    {
        'BACKEND': 'django.template.backends.django.DjangoTemplates',
        'DIRS': [],
        'APP_DIRS': True,
        'OPTIONS': {
            'context_processors': [
                'django.template.context_processors.request',
                'django.contrib.auth.context_processors.auth',
                'django.contrib.messages.context_processors.messages',
            ],
        },
    },
]

WSGI_APPLICATION = 'config.wsgi.application'


# Database: PostgreSQL (runs in WSL Ubuntu, reached on localhost)

DATABASES = {
    'default': {
        'ENGINE': 'django.db.backends.postgresql',
        'NAME': os.environ.get('DB_NAME', 'krushisetu'),
        'USER': os.environ.get('DB_USER', 'krushisetu'),
        'PASSWORD': os.environ.get('DB_PASSWORD', ''),
        # 127.0.0.1, not localhost: WSL does not forward IPv6 (::1), which costs a 5 s timeout per connection.
        'HOST': os.environ.get('DB_HOST', '127.0.0.1'),
        'PORT': os.environ.get('DB_PORT', '5432'),
        'CONN_MAX_AGE': 60,
        'CONN_HEALTH_CHECKS': True,
        'OPTIONS': {'connect_timeout': 5},
    }
}


# Cache: Redis (runs in WSL Ubuntu, reached on localhost)

CACHES = {
    'default': {
        'BACKEND': 'django.core.cache.backends.redis.RedisCache',
        'LOCATION': os.environ.get('REDIS_URL', 'redis://localhost:6379/0'),
        'KEY_PREFIX': 'krushisetu',
        'OPTIONS': {'socket_connect_timeout': 3, 'socket_timeout': 3},
    }
}


# Users: farmers and buyers sign in with mobile number + OTP, staff with email + password.

AUTH_USER_MODEL = 'accounts.User'
AUTHENTICATION_BACKENDS = ['accounts.backends.PhoneOrEmailBackend']


# Password validation (staff passwords)

AUTH_PASSWORD_VALIDATORS = [
    {'NAME': 'django.contrib.auth.password_validation.UserAttributeSimilarityValidator'},
    {'NAME': 'django.contrib.auth.password_validation.MinimumLengthValidator'},
    {'NAME': 'django.contrib.auth.password_validation.CommonPasswordValidator'},
    {'NAME': 'django.contrib.auth.password_validation.NumericPasswordValidator'},
]


# Internationalization

LANGUAGE_CODE = 'en-us'
TIME_ZONE = 'Asia/Kolkata'
USE_I18N = True
USE_TZ = True


# Static and uploaded files

STATIC_URL = 'static/'
STATIC_ROOT = BASE_DIR / 'staticfiles'
MEDIA_URL = 'media/'
MEDIA_ROOT = BASE_DIR / 'media'

DEFAULT_AUTO_FIELD = 'django.db.models.BigAutoField'


# Django REST Framework

REST_FRAMEWORK = {
    'DEFAULT_RENDERER_CLASSES': ['rest_framework.renderers.JSONRenderer']
    + (['rest_framework.renderers.BrowsableAPIRenderer'] if DEBUG else []),
    'DEFAULT_PAGINATION_CLASS': 'rest_framework.pagination.PageNumberPagination',
    'PAGE_SIZE': 20,
    # Every endpoint needs a signed-in user unless it says otherwise (AllowAny).
    'DEFAULT_AUTHENTICATION_CLASSES': ['rest_framework_simplejwt.authentication.JWTAuthentication'],
    'DEFAULT_PERMISSION_CLASSES': ['rest_framework.permissions.IsAuthenticated'],
    # A safety net against scraping and floods on every endpoint without its own limit
    # (per IP for visitors, per account when signed in). Far above what a person ever does.
    'DEFAULT_THROTTLE_CLASSES': ['rest_framework.throttling.AnonRateThrottle', 'rest_framework.throttling.UserRateThrottle'],
    # Behind a proxy (nginx, a load balancer) the visitor's IP is in X-Forwarded-For: set
    # DJANGO_NUM_PROXIES to how many proxies are in front, or every visitor shares the proxy's limits.
    'NUM_PROXIES': int(os.environ['DJANGO_NUM_PROXIES']) if os.environ.get('DJANGO_NUM_PROXIES') else None,
    # Per-IP limits for the sign-in endpoints (accounts.throttles.IpScopedThrottle).
    'DEFAULT_THROTTLE_RATES': {
        'anon': '3000/hour',
        'user': '6000/hour',
        'otp_send': '20/hour',
        'otp_verify': '60/hour',
        'signup': '20/hour',
        'google_signin': '60/hour',
        'admin_login': '10/minute',
        'listing_create': '30/day',   # per farmer
        'listing_view': '300/hour',   # per IP
        'listing_suggest': '1200/hour',  # per IP: search suggestions while typing (Algorithm 7)
        'contact_unlock': '60/hour',  # per buyer
        'requirement_post': '30/day',  # per buyer
        'support_ticket': '10/day',    # per user: new help tickets
        'support_message': '60/hour',  # per user: messages on their tickets
        'faq_vote': '30/hour',         # per user or IP: "Was this helpful?"
        'payment_order': '30/hour',    # per user: checkouts started (contact packs, boosts)
    },
}

# Sign-in tokens. The app sends "Authorization: Bearer <access>" and renews it with the refresh token.
SIMPLE_JWT = {
    'ACCESS_TOKEN_LIFETIME': timedelta(minutes=30),
    'REFRESH_TOKEN_LIFETIME': timedelta(days=30),
    'ROTATE_REFRESH_TOKENS': True,
    'BLACKLIST_AFTER_ROTATION': True,
    'AUTH_HEADER_TYPES': ('Bearer',),
}


# One-time codes (accounts/otp.py)

OTP_LENGTH = 6
OTP_TTL_SECONDS = 5 * 60
OTP_MAX_ATTEMPTS = 5
OTP_RESEND_SECONDS = 30
OTP_MAX_SENDS_PER_HOUR = 5
# Development only: also return the code in the API response, so the app can show it.
OTP_RETURN_CODE = env_bool('OTP_RETURN_CODE', DEBUG)
# How long a verified number may be used to finish signing up.
SIGNUP_TOKEN_MAX_AGE = 15 * 60
# Where text messages go. The console backend prints them in the runserver terminal.
SMS_BACKEND = os.environ.get('SMS_BACKEND', 'accounts.sms.ConsoleSmsBackend')
# Sign in with Google (accounts/google.py). The OAuth Client ID ("Web application") from Google Cloud
# Console -> APIs & Services -> Credentials. Empty: the Google button is not shown.
GOOGLE_CLIENT_ID = os.environ.get('GOOGLE_CLIENT_ID', '').strip()


# Crop listings (listings app)

LISTING_MAX_PHOTOS = 5
LISTING_PHOTO_MAX_BYTES = 5 * 1024 * 1024
# Photos are resized so the longer side is at most this many pixels.
LISTING_PHOTO_MAX_SIDE = 1280
# Profile photos are resized to at most this many pixels.
PROFILE_PHOTO_MAX_SIDE = 400

# Payments (payments app, docs/Payments-Module.md). The checkout follows Razorpay's flow: the server
# makes an order, the buyer or farmer pays in the checkout, and the server checks the signature before
# giving credits or a boost.
#   PAYMENT_GATEWAY=simulator  a built-in test gateway: the same flow, but nothing is charged and the
#                              purchases are marked as test purchases (the default while DEBUG is on)
#   PAYMENT_GATEWAY=razorpay   real payments; needs RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET and, for the
#                              webhook (Razorpay dashboard -> Webhooks -> /api/payments/webhook/), RAZORPAY_WEBHOOK_SECRET
# The old switch PAYMENTS_TEST_MODE=True still means "simulator" when PAYMENT_GATEWAY is not set.
PAYMENT_GATEWAY = os.environ.get('PAYMENT_GATEWAY') or ('simulator' if env_bool('PAYMENTS_TEST_MODE', DEBUG) else 'razorpay')
RAZORPAY_KEY_ID = os.environ.get('RAZORPAY_KEY_ID', '')
RAZORPAY_KEY_SECRET = os.environ.get('RAZORPAY_KEY_SECRET', '')
RAZORPAY_WEBHOOK_SECRET = os.environ.get('RAZORPAY_WEBHOOK_SECRET', '')
# True while purchases are test purchases (the simulator). The website and admin panel say so.
PAYMENTS_TEST_MODE = PAYMENT_GATEWAY == 'simulator'
# `manage.py test` never uses the real Razorpay account, whatever .env says: tests run on the simulator
# and the tests for the Razorpay code set fake keys themselves.
if sys.argv[1:2] == ['test']:
    PAYMENT_GATEWAY, PAYMENTS_TEST_MODE = 'simulator', True
    RAZORPAY_KEY_ID = RAZORPAY_KEY_SECRET = RAZORPAY_WEBHOOK_SECRET = ''
    # The site-wide safety-net limits would count every test request from 127.0.0.1 together.
    REST_FRAMEWORK['DEFAULT_THROTTLE_RATES'].update(anon=None, user=None)
    # Tests empty the cache (cache.clear() empties a whole Redis database), so they get their own
    # database (15) and never wipe the running site's cache.
    import re

    CACHES['default']['LOCATION'] = re.sub(r'(/\d+)?(\?.*)?$', lambda m: '/15' + (m.group(2) or ''), CACHES['default']['LOCATION'], count=1)

# Contact packs buyers buy to unlock farmer numbers: credits and price in rupees.
CONTACT_PACKS = {
    'starter': {'contacts': 1, 'price': 100},
    'standard': {'contacts': 20, 'price': 1599, 'popular': True},
    'premium': {'contacts': 30, 'price': 1999},
}
# How long an unlocked farmer number stays with the buyer. After that it is hidden and
# seeing it again costs another credit. The website text also says 15 days (frontend/src/i18n/buyer.js).
CONTACT_VISIBLE_DAYS = 15

# Buyer requirements: how many each buyer can have open at once.
MAX_OPEN_REQUIREMENTS = 10

# Boost plans: hours each plan adds, and their price in rupees.
BOOST_PLANS = {'quick': 15, 'day': 30, 'weekend': 72}
BOOST_PRICES = {'quick': 49, 'day': 89, 'weekend': 199}

# Smart Boost (docs/Smart-Boost-Algorithm.md). While a boost runs, the listing gets bonus points on
# top of its "best match" score:  bonus = BOOST_BONUS x relevance x price fairness x quality.
BOOST_BONUS = 25                # base bonus points (the score itself is out of 100)
BOOST_MAX_BONUS = 40            # never more than this
BOOST_PRICE_FAIR = 0.20         # price up to 20% above the market average: full bonus
BOOST_PRICE_HIGH = 0.50         # 20-50% above: half the bonus; more than 50% above: none
BOOST_MARKET_MIN = 3            # other listings of the same crop needed to judge the price
BOOST_BLOCK = 12                # in every 12 results ...
BOOST_PER_BLOCK = 3             # ... at most 3 get the bonus (and 1 per farmer, never two in a row)
BOOST_MAX_DAYS_AHEAD = 7        # a boost cannot be bought further ahead than this
BOOST_REMIND_HOURS = 2          # farmers are reminded this long before a boost ends

# Algorithm 4: counting how often boosts are shown (listings/impressions.py).
BOOST_SEEN_MINUTES = 30         # the same viewer counts once per listing in this time
BOOST_FLUSH_DAYS = 7            # flush_boost_counts moves counts of runs that ended this recently
BOOST_LOW_CLICK_MIN_SHOWN = 100 # judge the click rate only after this many impressions
BOOST_LOW_CLICK_RATE = 1.0      # below this % of impressions opened: tip to improve photos or price

# Algorithm 5: buyer interest profile (buyers/interests.py, docs/Buyer-Interest-Algorithm.md).
INTEREST_HALF_LIFE_DAYS = 14    # an interest is worth half as much after this many days
INTEREST_POINTS = {'search': 1, 'open': 2, 'save': 4, 'unlock': 6, 'requirement': 8}  # item points; category gets half
INTEREST_SEARCH_REPEAT_MINUTES = 10  # the same search counts once in this time
INTEREST_MAX_KEYS = 50          # keep only the strongest interests per buyer
INTEREST_MINIMUM = 0.25         # weaker interests are ignored: one search's crop (1) shows for ~28 days, its category (0.5) for ~14

# Algorithm 6: "Recommended for you" (buyers/recommend.py, docs/Recommendation-Algorithm.md).
RECOMMEND_SIZE = 8              # cards in the row
RECOMMEND_PER_FARMER = 2        # at most this many cards from one farmer
RECOMMEND_PER_ITEM = 3          # at most this many cards of one crop
RECOMMEND_INTEREST_WEIGHT = 0.6 # rec = 0.6 x interest + 0.4 x Algorithm 2 score
# Room for 5 phone photos in one upload (Django's default limit is 2.5 MB of form fields).
DATA_UPLOAD_MAX_MEMORY_SIZE = 10 * 1024 * 1024


# CORS: the React app (Vite dev server) calls the API from another port.

CORS_ALLOWED_ORIGINS = env_list('CORS_ALLOWED_ORIGINS', 'http://localhost:5173')
CSRF_TRUSTED_ORIGINS = env_list('CSRF_TRUSTED_ORIGINS', '')


# Security headers (all the time) and HTTPS-only rules (when DEBUG is off, i.e. on the live site).

X_FRAME_OPTIONS = 'DENY'                       # no other site can show ours in a frame (clickjacking)
SECURE_CONTENT_TYPE_NOSNIFF = True
SECURE_REFERRER_POLICY = 'strict-origin-when-cross-origin'
SECURE_CROSS_ORIGIN_OPENER_POLICY = 'same-origin'
SESSION_COOKIE_HTTPONLY = True
if not DEBUG:
    # The web server in front passes "X-Forwarded-Proto: https"; Django then knows the request was secure.
    SECURE_PROXY_SSL_HEADER = ('HTTP_X_FORWARDED_PROTO', 'https')
    SECURE_SSL_REDIRECT = env_bool('DJANGO_SSL_REDIRECT', True)  # http:// -> https://
    SECURE_REDIRECT_EXEMPT = [r'^api/health/$']                  # the host's health check may use plain http
    SESSION_COOKIE_SECURE = CSRF_COOKIE_SECURE = True             # cookies only over https
    # HSTS: browsers refuse plain http for this site for a year. Start lower (e.g. 3600) on the very
    # first deploy if you are unsure the certificate works, then raise it.
    SECURE_HSTS_SECONDS = int(os.environ.get('DJANGO_HSTS_SECONDS', 31536000))
    SECURE_HSTS_INCLUDE_SUBDOMAINS = env_bool('DJANGO_HSTS_SUBDOMAINS', True)
    SECURE_HSTS_PRELOAD = False

# Django's own /admin/ (database tables). Staff use the React admin panel, so on the live site
# it is off unless DJANGO_ADMIN_URL is set to a hard-to-guess path such as "office-7f3k2/".
DJANGO_ADMIN_URL = os.environ.get('DJANGO_ADMIN_URL', 'admin/' if DEBUG else '')

# Staff sign-in: after this many wrong passwords for one email, that email is locked for a while
# (accounts.views.AdminLoginView), whatever IP the attempts come from.
ADMIN_LOGIN_MAX_FAILURES = 5
ADMIN_LOGIN_LOCK_SECONDS = 15 * 60


# Logging on the live site: warnings and errors (with their traceback) go to the container log.
# Without this, Django writes nothing about a "500 server error" once DEBUG is off.

if not DEBUG:
    LOGGING = {
        'version': 1,
        'disable_existing_loggers': False,
        'formatters': {'line': {'format': '{asctime} {levelname} {name}: {message}', 'style': '{'}},
        'handlers': {'console': {'class': 'logging.StreamHandler', 'formatter': 'line'}},
        'root': {'handlers': ['console'], 'level': 'WARNING'},
        # Replaces Django's own handlers (they print only while DEBUG is on, or send email).
        'loggers': {'django': {'handlers': ['console'], 'level': 'WARNING', 'propagate': False}},
    }


# Email

MAILERS = {
    'default': {
        'BACKEND': 'django.core.mail.backends.console.EmailBackend',
    },
}
