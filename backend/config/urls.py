from django.contrib import admin
from django.http import JsonResponse
from django.urls import include, path


def health_check(_request):
    return JsonResponse({"status": "ok"})


urlpatterns = [
    path("health/", health_check, name="root-health"),
    path("admin/", admin.site.urls),
    path("api/v1/", include("core.urls")),
    path("api/v1/", include("profiles.urls")),
    path("api/v1/", include("projects.urls")),
    path("api/v1/", include("ai.urls")),
    path("api/v1/", include("briefs.urls")),
    path("api/v1/", include("changes.urls")),
    path("api/v1/", include("files.urls")),
]
