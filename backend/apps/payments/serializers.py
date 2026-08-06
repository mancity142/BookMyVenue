from rest_framework import serializers
from .models import Dispute


class DisputeSerializer(serializers.ModelSerializer):
    booking_id = serializers.IntegerField(source="booking.id", read_only=True)

    class Meta:
        model = Dispute
        fields = ["id", "booking_id", "stripe_dispute_id", "amount", "reason", "status", "created_at"]
