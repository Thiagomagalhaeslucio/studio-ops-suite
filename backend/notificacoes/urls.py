from rest_framework.routers import DefaultRouter

from .views import NotificacaoViewSet, TarefaViewSet

router = DefaultRouter()
router.register("tarefas", TarefaViewSet, basename="tarefa")
router.register("notificacoes", NotificacaoViewSet, basename="notificacao")

urlpatterns = router.urls
