import stripe
from django.conf import settings
from rest_framework import permissions, status, viewsets
from rest_framework.response import Response
from rest_framework.views import APIView
from django.http import HttpResponse
from django.views.decorators.csrf import csrf_exempt
from django.utils.decorators import method_decorator

from apps.bookings.models import Booking
from apps.core.permissions import IsAdmin, IsVenueOwner
from apps.accounts.models import OwnerProfile
from .models import Dispute
from .serializers import DisputeSerializer

stripe.api_key = settings.STRIPE_SECRET_KEY


def _stripe_not_configured():
    return Response(
        {"detail": "Stripe is not configured on the server. Set STRIPE_SECRET_KEY in backend/.env."},
        status=status.HTTP_501_NOT_IMPLEMENTED,
    )


class CreateCheckoutSessionView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request, booking_id):
        if not settings.STRIPE_SECRET_KEY:
            return _stripe_not_configured()

        try:
            booking = Booking.objects.get(id=booking_id, user=request.user)
        except Booking.DoesNotExist:
            return Response({"detail": "Booking not found."}, status=404)

        if booking.status != Booking.Status.AWAITING_PAYMENT:
            return Response({"detail": "This booking isn't awaiting payment."}, status=400)

        # Amount in paise (1 INR = 100 paise)
        amount_cents = int(booking.venue.price_per_hour * 100)

        try:
            session = stripe.checkout.Session.create(
                mode="payment",
                payment_method_types=["card"],
                line_items=[{
                    "price_data": {
                        "currency": settings.STRIPE_CURRENCY,
                        "product_data": {"name": f"Booking: {booking.venue.name}"},
                        "unit_amount": amount_cents,
                    },
                    "quantity": 1,
                }],
                billing_address_collection="required",
                shipping_address_collection={"allowed_countries": ["IN", "US"]},
                phone_number_collection={"enabled": True},
                customer_email=booking.user.email if hasattr(booking, "user") else None,
                metadata={"booking_id": str(booking.id)},
                success_url=f"{settings.FRONTEND_URL}/dashboard?payment=success&booking_id={booking.id}",
                cancel_url=f"{settings.FRONTEND_URL}/dashboard?payment=cancelled",
            )
        except stripe.error.StripeError as e:
            return Response({"detail": str(e)}, status=400)

        booking.stripe_checkout_session_id = session.id
        booking.save()
        return Response({"checkout_url": session.url})

class VerifyCheckoutSessionView(APIView):
    """
    Verify an existing Stripe Checkout session for a booking and update the booking status.
    """
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request, booking_id):
        try:
            booking = Booking.objects.get(id=booking_id, user=request.user)
        except Booking.DoesNotExist:
            return Response({"detail": "Booking not found."}, status=404)

        if not booking.stripe_checkout_session_id:
            return Response({"detail": "No Stripe checkout session found for this booking."}, status=400)

        try:
            session = stripe.checkout.Session.retrieve(booking.stripe_checkout_session_id)
        except stripe.error.StripeError as e:
            return Response({"detail": str(e)}, status=400)

        payment_status = getattr(session, "payment_status", None)
        session_status = getattr(session, "status", None)
        payment_intent = getattr(session, "payment_intent", "") or ""

        if payment_status == "paid" or session_status == "complete":
            booking.status = Booking.Status.CONFIRMED
            booking.stripe_payment_intent_id = str(payment_intent)
            booking.amount_paid = booking.venue.price_per_hour
            booking.save()
            return Response({"detail": "Booking confirmed."})

        return Response({"detail": "Payment not completed yet."}, status=400)


class RefundCheckoutSessionView(APIView):
    """
    Refund a paid booking and update the booking status.
    Only the venue owner or an admin can initiate a refund.
    """
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request, booking_id):
        if not settings.STRIPE_SECRET_KEY:
            return _stripe_not_configured()

        try:
            booking = Booking.objects.get(id=booking_id)
        except Booking.DoesNotExist:
            return Response({"detail": "Booking not found."}, status=404)

        if not (
            request.user.role == "ADMIN"
            or (request.user.role == "VENUE_OWNER" and booking.venue.owner_id == request.user.id)
        ):
            return Response({"detail": "Not permitted."}, status=403)

        if booking.status != Booking.Status.CONFIRMED or not booking.stripe_payment_intent_id:
            return Response({"detail": "Only confirmed booked payments can be refunded."}, status=400)

        try:
            refund = stripe.Refund.create(payment_intent=booking.stripe_payment_intent_id)
        except stripe.error.StripeError as e:
            return Response({"detail": str(e)}, status=400)

        booking.status = Booking.Status.REFUNDED
        booking.amount_paid = 0
        booking.save()
        return Response({"detail": "Booking refunded.", "refund_id": getattr(refund, "id", None)})


class CreateConnectAccountView(APIView):
    """
    Venue Owner onboarding for receiving payouts (Stripe Connect Express).
    Returns an onboarding URL to redirect the browser to.
    """
    permission_classes = [IsVenueOwner]

    def post(self, request):
        if not settings.STRIPE_SECRET_KEY:
            return _stripe_not_configured()

        profile, _ = OwnerProfile.objects.get_or_create(
            user=request.user, defaults={"business_name": request.user.username}
        )

        try:
            if not profile.stripe_connect_account_id:
                account = stripe.Account.create(type="express", email=request.user.email)
                profile.stripe_connect_account_id = account.id
                profile.save()

            link = stripe.AccountLink.create(
                account=profile.stripe_connect_account_id,
                refresh_url=f"{settings.FRONTEND_URL}/owner/dashboard?connect=refresh",
                return_url=f"{settings.FRONTEND_URL}/owner/dashboard?connect=success",
                type="account_onboarding",
            )
        except stripe.error.StripeError as e:
            return Response({"detail": str(e)}, status=400)

        return Response({"url": link.url})


@method_decorator(csrf_exempt, name="dispatch")
class StripeWebhookView(APIView):
    """
    Public endpoint - Stripe calls this directly, not the frontend.
    Always verifies the signature before trusting the payload.
    """
    permission_classes = [permissions.AllowAny]
    authentication_classes = []

    def post(self, request):
        if not settings.STRIPE_WEBHOOK_SECRET:
            return HttpResponse(status=501)

        payload = request.body
        sig_header = request.headers.get("Stripe-Signature", "")

        try:
            event = stripe.Webhook.construct_event(payload, sig_header, settings.STRIPE_WEBHOOK_SECRET)
        except (ValueError, stripe.error.SignatureVerificationError):
            return HttpResponse(status=400)

        if event["type"] == "checkout.session.completed":
            session = event["data"]["object"]
            
            # Safe property access across StripeObject vs dict
            metadata = getattr(session, "metadata", None) or (session.get("metadata") if isinstance(session, dict) else {}) or {}
            booking_id = metadata.get("booking_id") if isinstance(metadata, dict) else getattr(metadata, "booking_id", None)
            
            payment_intent = getattr(session, "payment_intent", "") or (session.get("payment_intent", "") if isinstance(session, dict) else "")

            if booking_id:
                try:
                    booking = Booking.objects.get(id=booking_id)
                    booking.status = Booking.Status.CONFIRMED
                    booking.stripe_payment_intent_id = str(payment_intent)
                    booking.amount_paid = booking.venue.price_per_hour
                    booking.save()
                except Booking.DoesNotExist:
                    pass

        elif event["type"] == "charge.dispute.created":
            d = event["data"]["object"]
            dispute_id = getattr(d, "id", None) or (d.get("id") if isinstance(d, dict) else None)
            amount = getattr(d, "amount", 0) or (d.get("amount", 0) if isinstance(d, dict) else 0)
            reason = getattr(d, "reason", "") or (d.get("reason", "") if isinstance(d, dict) else "")
            dispute_status = getattr(d, "status", "") or (d.get("status", "") if isinstance(d, dict) else "")

            if dispute_id:
                Dispute.objects.get_or_create(
                    stripe_dispute_id=dispute_id,
                    defaults={
                        "amount": amount / 100,
                        "reason": str(reason),
                        "status": str(dispute_status),
                    },
                )

        return HttpResponse(status=200)


class DisputeViewSet(viewsets.ReadOnlyModelViewSet):
    """Admin-only: view flagged payment disputes."""
    serializer_class = DisputeSerializer
    permission_classes = [IsAdmin]
    queryset = Dispute.objects.all()