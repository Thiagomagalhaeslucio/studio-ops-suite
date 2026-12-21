from rest_framework.routers import DefaultRouter

from .views import ConteudoEdicaoViewSet, FilaEdicaoTagViewSet

router = DefaultRouter()
router.register("tags", FilaEdicaoTagViewSet, basename="fila-edicao-tag")
router.register("", ConteudoEdicaoViewSet, basename="fila-edicao")

urlpatterns = router.urls
