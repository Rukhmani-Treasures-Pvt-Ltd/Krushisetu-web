from django.apps import AppConfig


class AccountsConfig(AppConfig):
    name = 'accounts'
    verbose_name = 'Accounts'

    def ready(self):
        from . import checks, signals  # noqa: F401  (startup checks; deletes profile photo files with their account)
