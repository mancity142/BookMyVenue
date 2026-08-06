from django.conf import settings
from google.oauth2 import id_token as google_id_token
from google.auth.transport import requests as google_requests
from rest_framework import generics, permissions, status
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.views import TokenObtainPairView
from .models import User
from .serializers import (
    RoleTokenObtainPairSerializer,
    UserRegisterSerializer,
    VenueOwnerRegisterSerializer,
    UserSerializer,
)


class RoleTokenObtainPairView(TokenObtainPairView):
    """Login endpoint - returns access/refresh tokens with role embedded."""
    serializer_class = RoleTokenObtainPairSerializer


class UserRegisterView(generics.CreateAPIView):
    """Public signup - always creates role=USER."""
    queryset = User.objects.all()
    serializer_class = UserRegisterSerializer
    permission_classes = [permissions.AllowAny]


class VenueOwnerRegisterView(generics.CreateAPIView):
    """Public signup for venue owners - creates User + OwnerProfile together."""
    queryset = User.objects.all()
    serializer_class = VenueOwnerRegisterSerializer
    permission_classes = [permissions.AllowAny]

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        return Response(UserSerializer(user).data, status=201)


class MeView(APIView):
    """Returns the current authenticated user's profile."""
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        return Response(UserSerializer(request.user).data)


class GoogleLoginView(APIView):
    """
    Verifies a Google ID token (sent by the frontend after Google Sign-In)
    and issues our own JWT pair, same shape as normal email/password login.
    Only ever creates/logs in role=USER accounts.
    """
    permission_classes = [permissions.AllowAny]

    def post(self, request):
        token = request.data.get("id_token")
        if not token:
            return Response({"detail": "id_token is required."}, status=status.HTTP_400_BAD_REQUEST)

        if not settings.GOOGLE_CLIENT_ID:
            return Response(
                {"detail": "Google sign-in is not configured on the server."},
                status=status.HTTP_501_NOT_IMPLEMENTED,
            )

        try:
            idinfo = google_id_token.verify_oauth2_token(
                token, google_requests.Request(), settings.GOOGLE_CLIENT_ID
            )
        except ValueError:
            return Response({"detail": "Invalid Google token."}, status=status.HTTP_400_BAD_REQUEST)

        email = idinfo.get("email")
        if not email:
            return Response({"detail": "Google account has no email."}, status=status.HTTP_400_BAD_REQUEST)

        user, created = User.objects.get_or_create(
            email=email,
            defaults={
                "username": email.split("@")[0],
                "role": User.Role.USER,
                "auth_provider": "google",
            },
        )
        if created:
            user.set_unusable_password()
            user.save()

        refresh = RoleTokenObtainPairSerializer.get_token(user)
        return Response({
            "access": str(refresh.access_token),
            "refresh": str(refresh),
            "role": user.role,
            "email": user.email,
        })
