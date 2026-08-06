from rest_framework import serializers
from .models import Venue, VenueImage, Amenity


class VenueImageSerializer(serializers.ModelSerializer):
    class Meta:
        model = VenueImage
        fields = ["id", "image", "uploaded_at"]
        read_only_fields = ["id", "uploaded_at"]


class AmenitySerializer(serializers.ModelSerializer):
    class Meta:
        model = Amenity
        fields = ["id", "name"]


class VenueSerializer(serializers.ModelSerializer):
    images = VenueImageSerializer(many=True, read_only=True)
    owner_email = serializers.EmailField(source="owner.email", read_only=True)

    class Meta:
        model = Venue
        fields = [
            "id", "owner", "owner_email", "name", "description", "venue_type",
            "city", "price_per_hour", "capacity", "latitude", "longitude",
            "status", "rejection_reason", "created_at", "images",
        ]
        read_only_fields = ["id", "owner", "status", "rejection_reason", "created_at"]


class VenueApprovalSerializer(serializers.ModelSerializer):
    class Meta:
        model = Venue
        fields = ["status", "rejection_reason"]
