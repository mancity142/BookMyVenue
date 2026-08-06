from django.urls import path
from rest_framework_simplejwt.views import TokenRefreshView
from .views import (
    RoleTokenObtainPairView,
    UserRegisterView,
    VenueOwnerRegisterView,
    MeView,
    GoogleLoginView,
)

urlpatterns = [
    path("register/user/", UserRegisterView.as_view(), name="register-user"),
    path("register/venue-owner/", VenueOwnerRegisterView.as_view(), name="register-owner"),
    path("login/", RoleTokenObtainPairView.as_view(), name="login"),
    path("google/", GoogleLoginView.as_view(), name="google-login"),
    path("refresh/", TokenRefreshView.as_view(), name="token-refresh"),
    path("me/", MeView.as_view(), name="me"),
]
