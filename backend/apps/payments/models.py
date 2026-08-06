from django.db import models
from apps.bookings.models import Booking


class Dispute(models.Model):
    """Mirrors a Stripe dispute so Admins can see it without hitting the Stripe API."""
    booking = models.ForeignKey(Booking, on_delete=models.SET_NULL, null=True, blank=True, related_name="disputes")
    stripe_dispute_id = models.CharField(max_length=255, unique=True)
    amount = models.DecimalField(max_digits=10, decimal_places=2)
    reason = models.CharField(max_length=255, blank=True)
    status = models.CharField(max_length=50, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"Dispute {self.stripe_dispute_id} ({self.status})"
