"""Phone numbers and places, checked the same way as the React app does."""
import re

from django.core.exceptions import ValidationError

# The 28 states and 8 union territories, in English. Same list as frontend/src/lib/indianStates.js.
INDIAN_STATES = [
    'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Goa', 'Gujarat', 'Haryana',
    'Himachal Pradesh', 'Jharkhand', 'Karnataka', 'Kerala', 'Madhya Pradesh', 'Maharashtra', 'Manipur',
    'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana',
    'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal',
    'Andaman and Nicobar Islands', 'Chandigarh', 'Dadra and Nagar Haveli and Daman and Diu', 'Delhi',
    'Jammu and Kashmir', 'Ladakh', 'Lakshadweep', 'Puducherry',
]
STATE_CHOICES = [(state, state) for state in INDIAN_STATES]

# Indian mobile numbers start with 6, 7, 8 or 9 and have 10 digits.
MOBILE = re.compile(r'^[6-9]\d{9}$')


def normalize_phone(value):
    """Returns an Indian mobile number as +91XXXXXXXXXX, or raises ValidationError.

    Accepts "98765 43210", "09876543210", "919876543210" and "+91 98765-43210".
    """
    digits = re.sub(r'[\s\-()]', '', str(value or ''))
    if digits.startswith('+91'):
        digits = digits[3:]
    elif digits.startswith('91') and len(digits) == 12:
        digits = digits[2:]
    elif digits.startswith('0') and len(digits) == 11:
        digits = digits[1:]
    if not MOBILE.match(digits):
        raise ValidationError('Enter a valid 10-digit Indian mobile number.', code='invalid_phone')
    return f'+91{digits}'


def validate_phone(value):
    """Model validator: the stored value must already be in +91XXXXXXXXXX form."""
    if normalize_phone(value) != value:
        raise ValidationError('Phone must be stored as +91 followed by 10 digits.', code='invalid_phone')
