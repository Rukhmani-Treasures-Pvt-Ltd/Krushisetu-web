"""The only place a buyer's credit balance changes.

Each change locks the buyer's row, so two taps at the same moment cannot spend the same credit,
and writes a CreditEntry, so the balance can always be explained.
"""
from django.db import transaction

from accounts.models import User

from .models import CreditEntry


class NoCredits(Exception):
    pass


def locked_user(user_id):
    return User.objects.select_for_update().get(pk=user_id)


@transaction.atomic
def change_credits(user_id, change, reason, **details):
    """Adds (or with a negative change, uses) credits. Returns the CreditEntry. Raises NoCredits."""
    user = locked_user(user_id)
    balance = user.contact_credits + change
    if balance < 0:
        raise NoCredits
    user.contact_credits = balance
    user.save(update_fields=['contact_credits'])
    return CreditEntry.objects.create(buyer=user, change=change, balance_after=balance, reason=reason, **details)
