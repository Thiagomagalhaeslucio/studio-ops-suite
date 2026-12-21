from rest_framework.routers import DefaultRouter

from .views import RegistroAuditoriaViewSet

router = DefaultRouter()
router.register("", RegistroAuditoriaViewSet, basename="auditoria")

urlpatterns = router.urls
