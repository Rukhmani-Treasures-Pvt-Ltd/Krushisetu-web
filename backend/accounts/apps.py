from django.apps import AppConfig


class AccountsConfig(AppConfig):
    name = 'accounts'
    verbose_name = 'Accounts'

    def ready(self):
        from . import signals  # noqa: F401  (deletes profile photo files with their account)
