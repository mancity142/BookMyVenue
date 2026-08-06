from rest_framework import serializers
from .models import Booking
from apps.venues.models import Venue


class BookingSerializer(serializers.ModelSerializer):
    venue_name = serializers.CharField(source="venue.name", read_only=True)
    venue_price_per_hour = serializers.DecimalField(source="venue.price_per_hour", read_only=True, max_digits=10, decimal_places=2)
    user_email = serializers.EmailField(source="user.email", read_only=True)

    class Meta:
        model = Booking
        fields = [
            "id", "user", "user_email", "venue", "venue_name", "venue_price_per_hour", "date",
            "start_time", "end_time", "status", "amount_paid", "created_at",
        ]
        read_only_fields = ["id", "user", "status", "amount_paid", "created_at"]

    def validate_venue(self, value):
        if value.status != Venue.Status.APPROVED:
            raise serializers.ValidationError("This venue is not currently bookable.")
        return value
