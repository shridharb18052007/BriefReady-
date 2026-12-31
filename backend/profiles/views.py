from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from core.models import Profile
from core.permissions import stub_response

from .serializers import ProfileSerializer


class ProfileMeView(APIView):
    """Read or update only the authenticated user's own freelancer profile."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        profile, _ = Profile.objects.get_or_create(user=request.user)
        serializer = ProfileSerializer(profile)
        return Response(serializer.data, status=status.HTTP_200_OK)

    def put(self, request):
        profile, _ = Profile.objects.get_or_create(user=request.user)
        serializer = ProfileSerializer(profile, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save(user=request.user)
        return Response(serializer.data, status=status.HTTP_200_OK)


class ProfileParseView(APIView):
    """Placeholder for Om's AI profile text parsing endpoint."""

    permission_classes = [IsAuthenticated]

    def post(self, request):
        return stub_response("Parse profile text with AI", "Shourya / Om (backend/profiles)")
