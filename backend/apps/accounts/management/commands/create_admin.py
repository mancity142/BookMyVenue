"""
Provisions an Admin account for BookMyVenue.

Admins are never self-registered through the public API (see
apps/accounts/views.py) - this command is the deliberate, out-of-band way
to create one, run by whoever operates the platform.

Usage:
    python manage.py create_admin
    python manage.py create_admin --username admin1 --email admin@bookmyvenue.com --noinput
    (--noinput requires --password too, and is meant for scripts/CI, not interactive use)
"""
import getpass

from django.core.management.base import BaseCommand, CommandError
from django.core.exceptions import ValidationError
from django.contrib.auth.password_validation import validate_password

from apps.accounts.models import User


class Command(BaseCommand):
    help = "Create an Admin account (role=ADMIN) for BookMyVenue. Admins cannot self-register."

    def add_arguments(self, parser):
        parser.add_argument("--username", help="Username for the new Admin account")
        parser.add_argument("--email", help="Email for the new Admin account")
        parser.add_argument("--password", help="Password (only used with --noinput)")
        parser.add_argument(
            "--noinput",
            action="store_true",
            help="Skip interactive prompts. Requires --username, --email, and --password.",
        )

    def handle(self, *args, **options):
        noinput = options["noinput"]

        if noinput:
            username = options.get("username")
            email = options.get("email")
            password = options.get("password")
            if not (username and email and password):
                raise CommandError("--noinput requires --username, --email, and --password.")
        else:
            username = options.get("username") or self._prompt_username()
            email = options.get("email") or self._prompt_email()
            password = options.get("password") or self._prompt_password()

        # Validate uniqueness up front with clear errors, rather than letting
        # the database throw a raw IntegrityError.
        if User.objects.filter(username__iexact=username).exists():
            raise CommandError(f"Username '{username}' is already taken.")
        if User.objects.filter(email__iexact=email).exists():
            raise CommandError(f"An account with email '{email}' already exists.")

        try:
            validate_password(password)
        except ValidationError as e:
            raise CommandError("Password is too weak: " + " ".join(e.messages))

        user = User.objects.create_user(
            username=username,
            email=email,
            password=password,
            role=User.Role.ADMIN,
        )

        self.stdout.write(self.style.SUCCESS(
            f"\nAdmin account created successfully:\n"
            f"  Username: {user.username}\n"
            f"  Email:    {user.email}\n"
            f"  Role:     {user.role}\n\n"
            f"Log in at http://localhost:3000/login with these credentials."
        ))

    def _prompt_username(self):
        while True:
            username = input("Admin username: ").strip()
            if not username:
                self.stderr.write("Username cannot be blank.")
                continue
            if User.objects.filter(username__iexact=username).exists():
                self.stderr.write(f"'{username}' is already taken. Try another.")
                continue
            return username

    def _prompt_email(self):
        while True:
            email = input("Admin email: ").strip()
            if not email or "@" not in email:
                self.stderr.write("Please enter a valid email address.")
                continue
            if User.objects.filter(email__iexact=email).exists():
                self.stderr.write(f"An account with email '{email}' already exists.")
                continue
            return email

    def _prompt_password(self):
        while True:
            password = getpass.getpass("Admin password (input hidden): ")
            confirm = getpass.getpass("Confirm password: ")
            if password != confirm:
                self.stderr.write("Passwords didn't match. Try again.")
                continue
            try:
                validate_password(password)
            except ValidationError as e:
                self.stderr.write("Password is too weak: " + " ".join(e.messages))
                continue
            return password
