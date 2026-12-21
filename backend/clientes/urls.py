from rest_framework.routers import DefaultRouter

from .views import (
    ClienteContratoViewSet,
    ClienteInformacaoImportanteViewSet,
    ClienteRedeViewSet,
    ClienteViewSet,
    ClienteVisibilidadeViewSet,
)

router = DefaultRouter()
router.register("informacoes-importantes", ClienteInformacaoImportanteViewSet, basename="cliente-informacao")
router.register("contratos", ClienteContratoViewSet, basename="cliente-contrato")
router.register("redes", ClienteRedeViewSet, basename="cliente-rede")
router.register("visibilidades", ClienteVisibilidadeViewSet, basename="cliente-visibilidade")
router.register("", ClienteViewSet, basename="cliente")

urlpatterns = router.urls
