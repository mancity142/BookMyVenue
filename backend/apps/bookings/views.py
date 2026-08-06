from django.db import IntegrityError
from rest_framework import viewsets, permissions
from rest_framework.decorators import action
from rest_framework.response import Response
from .models import Booking
from .serializers import BookingSerializer


class BookingViewSet(viewsets.ModelViewSet):
    """
    Role-scoped booking access:
      - USER sees only their own bookings, can create/cancel.
      - VENUE_OWNER sees bookings for venues they own, can accept/decline.
      - ADMIN sees everything.
    """
    serializer_class = BookingSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        user = self.request.user
        if user.role == "ADMIN":
            return Booking.objects.all()
        if user.role == "VENUE_OWNER":
            return Booking.objects.filter(venue__owner=user)
        return Booking.objects.filter(user=user)

    def perform_create(self, serializer):
        try:
            serializer.save(user=self.request.user, status=Booking.Status.PENDING)
        except IntegrityError:
            from rest_framework.exceptions import ValidationError
            raise ValidationError("That time slot is already booked.")

    @action(detail=True, methods=["post"])
    def accept(self, request, pk=None):
        booking = self.get_object()
        if request.user.role not in ("VENUE_OWNER", "ADMIN") or (
            request.user.role == "VENUE_OWNER" and booking.venue.owner_id != request.user.id
        ):
            return Response({"detail": "Not permitted."}, status=403)
        # Owner accepts -> now the User needs to pay to lock in the slot.
        booking.status = Booking.Status.AWAITING_PAYMENT
        booking.save()
        return Response(BookingSerializer(booking).data)

    @action(detail=True, methods=["post"])
    def decline(self, request, pk=None):
        booking = self.get_object()
        if request.user.role not in ("VENUE_OWNER", "ADMIN") or (
            request.user.role == "VENUE_OWNER" and booking.venue.owner_id != request.user.id
        ):
            return Response({"detail": "Not permitted."}, status=403)
        booking.status = Booking.Status.DECLINED
        booking.save()
        return Response(BookingSerializer(booking).data)

    @action(detail=True, methods=["post"])
    def cancel(self, request, pk=None):
        booking = self.get_object()
        if booking.user_id != request.user.id and request.user.role != "ADMIN":
            return Response({"detail": "Not permitted."}, status=403)
        booking.status = Booking.Status.CANCELLED
        booking.save()
        return Response(BookingSerializer(booking).data)

    @action(detail=True, methods=["post"])
    def request_refund(self, request, pk=None):
        booking = self.get_object()
        if booking.user_id != request.user.id:
            return Response({"detail": "Not permitted."}, status=403)
        if booking.status != Booking.Status.CONFIRMED:
            return Response({"detail": "Only confirmed bookings can request a refund."}, status=400)
        booking.status = Booking.Status.REFUND_REQUESTED
        booking.save()
        return Response(BookingSerializer(booking).data)

    @action(detail=True, methods=["post"])
    def approve_refund(self, request, pk=None):
        booking = self.get_object()
        if request.user.role not in ("VENUE_OWNER", "ADMIN") or (
            request.user.role == "VENUE_OWNER" and booking.venue.owner_id != request.user.id
        ):
            return Response({"detail": "Not permitted."}, status=403)
        if booking.status != Booking.Status.REFUND_REQUESTED:
            return Response({"detail": "No refund request pending."}, status=400)
        if not booking.stripe_payment_intent_id:
            return Response({"detail": "No payment intent found for this booking."}, status=400)

        try:
            refund = stripe.Refund.create(payment_intent=booking.stripe_payment_intent_id)
        except stripe.error.StripeError as e:
            return Response({"detail": str(e)}, status=400)

        booking.status = Booking.Status.REFUNDED
        booking.amount_paid = 0
        booking.save()
        return Response({"detail": "Refund approved and processed.", "refund_id": getattr(refund, "id", None)})

    @action(detail=True, methods=["post"])
    def deny_refund(self, request, pk=None):
        booking = self.get_object()
        if request.user.role not in ("VENUE_OWNER", "ADMIN") or (
            request.user.role == "VENUE_OWNER" and booking.venue.owner_id != request.user.id
        ):
            return Response({"detail": "Not permitted."}, status=403)
        if booking.status != Booking.Status.REFUND_REQUESTED:
            return Response({"detail": "No refund request pending."}, status=400)
        booking.status = Booking.Status.CONFIRMED
        booking.save()
        return Response(BookingSerializer(booking).data)
