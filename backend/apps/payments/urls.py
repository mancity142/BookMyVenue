from django.urls import path
from rest_framework.routers import DefaultRouter
from .views import (
    CreateCheckoutSessionView,
    VerifyCheckoutSessionView,
    RefundCheckoutSessionView,
    CreateConnectAccountView,
    StripeWebhookView,
    DisputeViewSet,
)

router = DefaultRouter()
router.register("disputes", DisputeViewSet, basename="dispute")

urlpatterns = [
    path("checkout/<int:booking_id>/", CreateCheckoutSessionView.as_view(), name="create-checkout"),
    path("checkout/<int:booking_id>/verify/", VerifyCheckoutSessionView.as_view(), name="verify-checkout"),
    path("checkout/<int:booking_id>/refund/", RefundCheckoutSessionView.as_view(), name="refund-checkout"),
    path("connect/onboard/", CreateConnectAccountView.as_view(), name="connect-onboard"),
    path("webhook/", StripeWebhookView.as_view(), name="stripe-webhook"),
] + router.urls
