from rest_framework.routers import DefaultRouter

from .views import CaptacaoCriterioViewSet, CaptacaoItemViewSet, CaptacaoSessaoViewSet

router = DefaultRouter()
router.register("criterios", CaptacaoCriterioViewSet, basename="captacao-criterio")
router.register("itens", CaptacaoItemViewSet, basename="captacao-item")
router.register("", CaptacaoSessaoViewSet, basename="captacao-sessao")

urlpatterns = router.urls
