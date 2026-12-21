from rest_framework.routers import DefaultRouter

from .views import ConteudoViewSet

router = DefaultRouter()
router.register("", ConteudoViewSet, basename="conteudo")

urlpatterns = router.urls
