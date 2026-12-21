from django.utils import timezone
from rest_framework import mixins, permissions, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from auditoria.models import RegistroAuditoria
from auditoria.registro import AuditoriaMixin, registrar
from usuarios.permissions import IsAdmin

from .models import Notificacao, Tarefa
from .serializers import NotificacaoSerializer, TarefaSerializer
from .servicos import nome_do_usuario, notificar


class TarefaViewSet(AuditoriaMixin, viewsets.ModelViewSet):
    """Admin vê e gerencia todas; funcionário só vê as suas e só pode concluí-las."""

    auditoria_tipo = "tarefa"
    queryset = Tarefa.objects.select_related("responsavel", "cliente")
    serializer_class = TarefaSerializer
    filterset_fields = ["responsavel", "concluida", "cliente"]

    def get_permissions(self):
        if self.action in ("create", "update", "partial_update", "destroy"):
            return [IsAdmin()]
        return [permissions.IsAuthenticated()]

    def get_queryset(self):
        queryset = super().get_queryset()
        if self.request.user.is_admin:
            return queryset
        return queryset.filter(responsavel=self.request.user)

    def descrever(self, obj):
        return f"a tarefa '{obj.titulo}' de {nome_do_usuario(obj.responsavel)}"

    def _registrar(self, tarefa, verbo):
        registrar(
            self.request, RegistroAuditoria.Acao.ALTEROU, "tarefa",
            f"{verbo} {self.descrever(tarefa)}", objeto_id=tarefa.pk,
        )

    def _avisar_responsavel(self, tarefa):
        if tarefa.responsavel_id != self.request.user.pk:
            notificar(
                tarefa.responsavel,
                Notificacao.Tipo.TAREFA,
                f"{nome_do_usuario(self.request.user)} atribuiu uma tarefa a você: {tarefa.titulo}",
                "/notificacoes",
            )

    def perform_create(self, serializer):
        tarefa = serializer.save(criado_por=self.request.user)
        self.auditar(RegistroAuditoria.Acao.CRIOU, tarefa)
        self._avisar_responsavel(tarefa)

    def perform_update(self, serializer):
        responsavel_antes = serializer.instance.responsavel_id
        tarefa = serializer.save()
        if tarefa.responsavel_id != responsavel_antes:
            self._avisar_responsavel(tarefa)
        self._registrar(tarefa, "alterou")

    @action(detail=True, methods=["post"])
    def concluir(self, request, pk=None):
        tarefa = self.get_object()
        if not tarefa.concluida:
            tarefa.concluida = True
            tarefa.concluida_em = timezone.now()
            tarefa.save(update_fields=["concluida", "concluida_em"])
            self._registrar(tarefa, "concluiu")
        return Response(self.get_serializer(tarefa).data)

    @action(detail=True, methods=["post"])
    def reabrir(self, request, pk=None):
        """Volta a tarefa para 'A fazer'. Mesma regra do concluir: o responsável ou o Admin."""
        tarefa = self.get_object()
        if tarefa.concluida:
            tarefa.concluida = False
            tarefa.concluida_em = None
            tarefa.save(update_fields=["concluida", "concluida_em"])
            self._registrar(tarefa, "reabriu")
        return Response(self.get_serializer(tarefa).data)


class NotificacaoViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, viewsets.GenericViewSet):
    """Só as notificações do usuário logado."""

    serializer_class = NotificacaoSerializer
    permission_classes = [permissions.IsAuthenticated]
    filterset_fields = ["lida", "tipo"]

    def get_queryset(self):
        return Notificacao.objects.filter(usuario=self.request.user)

    @action(detail=True, methods=["post"], url_path="marcar-lida")
    def marcar_lida(self, request, pk=None):
        notificacao = self.get_object()
        if not notificacao.lida:
            notificacao.lida = True
            notificacao.lida_em = timezone.now()
            notificacao.save(update_fields=["lida", "lida_em"])
        return Response(self.get_serializer(notificacao).data)

    @action(detail=False, methods=["post"], url_path="marcar-todas-lidas")
    def marcar_todas_lidas(self, request):
        marcadas = self.get_queryset().filter(lida=False).update(lida=True, lida_em=timezone.now())
        return Response({"marcadas": marcadas})
