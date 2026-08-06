from django.contrib.auth.models import AbstractUser
from django.db import models


class User(AbstractUser):
    class Role(models.TextChoices):
        USER = "USER", "User"
        VENUE_OWNER = "VENUE_OWNER", "Venue Owner"
        ADMIN = "ADMIN", "Admin"

    role = models.CharField(max_length=20, choices=Role.choices, default=Role.USER)
    auth_provider = models.CharField(max_length=20, default="email")  # "email" | "google"

    def __str__(self):
        return f"{self.email} ({self.role})"


class OwnerProfile(models.Model):
    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name="owner_profile")
    business_name = models.CharField(max_length=255)
    stripe_connect_account_id = models.CharField(max_length=255, blank=True)
    payout_enabled = models.BooleanField(default=False)

    def __str__(self):
        return self.business_name
