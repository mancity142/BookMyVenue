from rest_framework.routers import DefaultRouter
from .views import PublicVenueViewSet, OwnerVenueViewSet, AdminVenueViewSet

router = DefaultRouter()
router.register("public", PublicVenueViewSet, basename="venue-public")
router.register("owner", OwnerVenueViewSet, basename="venue-owner")
router.register("admin", AdminVenueViewSet, basename="venue-admin")

urlpatterns = router.urls
