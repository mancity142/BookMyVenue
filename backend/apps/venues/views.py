import math
from decimal import Decimal, InvalidOperation

import django_filters
from django_filters.rest_framework import DjangoFilterBackend
from rest_framework import viewsets, permissions, filters, parsers
from rest_framework.decorators import action
from rest_framework.response import Response
from apps.core.permissions import IsVenueOwner, IsOwnerOfObject, IsAdmin
from .models import Venue, VenueImage
from .serializers import VenueSerializer, VenueImageSerializer


class VenueFilter(django_filters.FilterSet):
    venue_type = django_filters.CharFilter(field_name="venue_type", lookup_expr="iexact")
    min_price = django_filters.NumberFilter(method="filter_min_price")
    max_price = django_filters.NumberFilter(method="filter_max_price")
    min_capacity = django_filters.NumberFilter(field_name="capacity", lookup_expr="gte")
    max_capacity = django_filters.NumberFilter(field_name="capacity", lookup_expr="lte")
    date = django_filters.DateFilter(method="filter_booked_date")

    class Meta:
        model = Venue
        fields = [
            "venue_type",
            "city",
            "min_price",
            "max_price",
            "min_capacity",
            "max_capacity",
            "date",
        ]

    def filter_min_price(self, queryset, name, value):
        try:
            price = Decimal(value)
        except (TypeError, InvalidOperation):
            return queryset
        return queryset.filter(price_per_hour__gte=price)

    def filter_max_price(self, queryset, name, value):
        try:
            price = Decimal(value)
        except (TypeError, InvalidOperation):
            return queryset
        return queryset.filter(price_per_hour__lte=price)

    def filter_booked_date(self, queryset, name, value):
        return queryset.exclude(bookings__date=value)


def haversine_km(lat1, lon1, lat2, lon2):
    """Great-circle distance between two lat/lng points, in kilometers."""
    R = 6371.0
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lon2 - lon1)
    a = math.sin(d_phi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2) ** 2
    return 2 * R * math.asin(math.sqrt(a))


class PublicVenueViewSet(viewsets.ReadOnlyModelViewSet):
    """Search & browse - only approved venues, open to any authenticated user."""
    serializer_class = VenueSerializer
    permission_classes = [permissions.IsAuthenticated]
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_class = VenueFilter
    search_fields = ["name", "city", "description"]
    ordering_fields = ["price_per_hour", "capacity", "created_at"]

    def get_queryset(self):
        return Venue.objects.filter(status=Venue.Status.APPROVED)

    @action(detail=False, methods=["get"])
    def types(self, request):
        """Return all approved venue types for dropdown selection."""
        types = Venue.objects.filter(status=Venue.Status.APPROVED).values_list("venue_type", flat=True).distinct().order_by("venue_type")
        return Response(list(types))

    @action(detail=False, methods=["get"])
    def nearby(self, request):
        """?lat=<float>&lng=<float>&radius_km=<float, default 25>"""
        try:
            lat = float(request.query_params.get("lat"))
            lng = float(request.query_params.get("lng"))
        except (TypeError, ValueError):
            return Response({"detail": "lat and lng query params are required."}, status=400)
        radius_km = float(request.query_params.get("radius_km", 25))

        candidates = Venue.objects.filter(
            status=Venue.Status.APPROVED,
            latitude__isnull=False,
            longitude__isnull=False,
        )
        results = []
        for v in candidates:
            dist = haversine_km(lat, lng, v.latitude, v.longitude)
            if dist <= radius_km:
                results.append((dist, v))
        results.sort(key=lambda pair: pair[0])

        data = []
        for dist, v in results:
            item = VenueSerializer(v).data
            item["distance_km"] = round(dist, 2)
            data.append(item)
        return Response(data)


class OwnerVenueViewSet(viewsets.ModelViewSet):
    """Venue Owner CRUD - scoped strictly to venues they own."""
    serializer_class = VenueSerializer
    permission_classes = [IsVenueOwner, IsOwnerOfObject]

    def get_queryset(self):
        return Venue.objects.filter(owner=self.request.user)

    def perform_create(self, serializer):
        serializer.save(owner=self.request.user, status=Venue.Status.PENDING)

    @action(detail=True, methods=["post"], parser_classes=[parsers.MultiPartParser, parsers.FormParser])
    def upload_image(self, request, pk=None):
        """Owner uploads one or more images for their own venue."""
        venue = self.get_object()
        files = request.FILES.getlist("image")
        if not files:
            return Response({"detail": "No image file provided (field name: 'image')."}, status=400)
        created = []
        for f in files:
            img = VenueImage.objects.create(venue=venue, image=f)
            created.append(VenueImageSerializer(img).data)
        return Response(created, status=201)

    @action(detail=True, methods=["delete"], url_path="images/(?P<image_id>[^/.]+)")
    def delete_image(self, request, pk=None, image_id=None):
        venue = self.get_object()
        deleted, _ = VenueImage.objects.filter(id=image_id, venue=venue).delete()
        if not deleted:
            return Response({"detail": "Image not found."}, status=404)
        return Response(status=204)


class AdminVenueViewSet(viewsets.ModelViewSet):
    """Admin - full visibility + approve/reject workflow."""
    serializer_class = VenueSerializer
    permission_classes = [IsAdmin]
    queryset = Venue.objects.all()
    filter_backends = [DjangoFilterBackend]
    filterset_fields = ["status", "venue_type", "city"]

    @action(detail=True, methods=["post"])
    def approve(self, request, pk=None):
        venue = self.get_object()
        venue.status = Venue.Status.APPROVED
        venue.rejection_reason = ""
        venue.save()
        return Response(VenueSerializer(venue).data)

    @action(detail=True, methods=["post"])
    def reject(self, request, pk=None):
        venue = self.get_object()
        venue.status = Venue.Status.REJECTED
        venue.rejection_reason = request.data.get("reason", "")
        venue.save()
        return Response(VenueSerializer(venue).data)
