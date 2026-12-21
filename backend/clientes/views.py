from django.utils import timezone
from rest_framework import permissions, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.filters import SearchFilter

from django_filters.rest_framework import DjangoFilterBackend

from auditoria.models import RegistroAuditoria
from auditoria.registro import AuditoriaMixin, registrar
from notificacoes.servicos import nome_do_usuario, notificar_admins
from usuarios.permissions import IsAdmin, IsAdminOrReadOnly

from .visibilidade import filtrar_clientes_acessiveis
from .models import Cliente, ClienteContrato, ClienteInformacaoImportante, ClienteRede, ClienteVisibilidade
from .serializers import (
    ClienteContratoSerializer,
    ClienteInformacaoImportanteSerializer,
    ClienteRedeSerializer,
    ClienteSerializer,
    ClienteVisibilidadeSerializer,
)


class ClienteViewSet(AuditoriaMixin, viewsets.ModelViewSet):
    """
    Endpoint principal de clientes. Funcionário e Admin acessam igual —
    o que muda é o QUE cada um vê: funcionário só enxerga os clientes
    liberados pela visibilidade (ver clientes/visibilidade.py).
    """

    auditoria_tipo = "cliente"
    queryset = Cliente.objects.all().prefetch_related("redes", "regras_recorrentes", "whatsapps")
    serializer_class = ClienteSerializer
    permission_classes = [permissions.IsAuthenticated]
    filter_backends = [DjangoFilterBackend, SearchFilter]
    filterset_fields = ["status", "segmento"]
    search_fields = ["nome", "apelido", "segmento"]

    def get_permissions(self):
        if self.action in ("destroy", "restaurar"):
            return [IsAdmin()]
        return super().get_permissions()

    def get_queryset(self):
        # lixeira (?excluidos=1) e restaurar só existem para Admin
        lixeira = self.action == "restaurar" or (
            self.action == "list" and self.request.query_params.get("excluidos") in ("1", "true")
        )
        queryset = super().get_queryset()
        if lixeira and not self.request.user.is_admin:
            return queryset.none()
        return filtrar_clientes_acessiveis(queryset, self.request.user, "", excluidos=lixeira)

    def descrever(self, obj):
        return f"o cliente '{obj.nome}'"

    def perform_destroy(self, instance):
        """Não apaga: manda para a lixeira (restaurável por 60 dias)."""
        instance.excluido_em = timezone.now()
        instance.save(update_fields=["excluido_em"])
        self.auditar(RegistroAuditoria.Acao.EXCLUIU, instance)
        notificar_admins(
            "cliente_excluido",
            f"{nome_do_usuario(self.request.user)} excluiu o cliente '{instance.nome}'. Ele fica na lixeira por 60 dias.",
            "/clientes",
            exceto=self.request.user,
        )

    @action(detail=True, methods=["post"])
    def restaurar(self, request, pk=None):
        cliente = self.get_object()
        cliente.excluido_em = None
        cliente.save(update_fields=["excluido_em"])
        self.auditar(RegistroAuditoria.Acao.RESTAUROU, cliente)
        return Response(self.get_serializer(cliente).data)


class ClienteRedeViewSet(viewsets.ModelViewSet):
    queryset = ClienteRede.objects.select_related("cliente")
    serializer_class = ClienteRedeSerializer
    permission_classes = [IsAdminOrReadOnly]
    filterset_fields = ["cliente", "rede"]

    def get_queryset(self):
        return filtrar_clientes_acessiveis(super().get_queryset(), self.request.user, "cliente__")


class ClienteContratoViewSet(AuditoriaMixin, viewsets.ModelViewSet):
    """🔒 Exclusivo Admin — aba Contrato do cadastro."""

    auditoria_tipo = "contrato"
    queryset = ClienteContrato.objects.select_related("cliente")
    serializer_class = ClienteContratoSerializer
    permission_classes = [IsAdmin]
    filter_backends = [DjangoFilterBackend, SearchFilter]
    filterset_fields = ["cliente"]
    search_fields = ["cliente__nome"]   # ← busca pelo nome do cliente associado
    CAMPOS_AUDITADOS = ("valor", "inicio", "fim", "arquivo_url")

    def get_queryset(self):
        return filtrar_clientes_acessiveis(super().get_queryset(), self.request.user, "cliente__")

    def descrever(self, obj):
        return f"o contrato do cliente {obj.cliente.nome}"

    def _campos(self, obj):
        return {c: (None if getattr(obj, c) in (None, "") else str(getattr(obj, c))) for c in self.CAMPOS_AUDITADOS}

    def auditar(self, acao, obj, detalhes=None):
        if acao == RegistroAuditoria.Acao.CRIOU:
            detalhes = {"antes": {}, "depois": self._campos(obj)}
        super().auditar(acao, obj, detalhes)
        self._avisar_admins(acao, obj.cliente.nome)

    def _avisar_admins(self, acao, nome_cliente):
        notificar_admins(
            "contrato",
            f"{nome_do_usuario(self.request.user)} {acao} o contrato do cliente {nome_cliente}.",
            "/clientes",
            exceto=self.request.user,
        )

    def perform_destroy(self, instance):
        descricao, objeto_id, antes = self.descrever(instance), instance.pk, self._campos(instance)
        viewsets.ModelViewSet.perform_destroy(self, instance)
        registrar(
            self.request,
            RegistroAuditoria.Acao.APAGOU,
            self.auditoria_tipo,
            f"apagou {descricao}",
            objeto_id=objeto_id,
            detalhes={"antes": antes, "depois": {}},
        )
        self._avisar_admins(RegistroAuditoria.Acao.APAGOU, instance.cliente.nome)

    def perform_update(self, serializer):
        antes = self._campos(serializer.instance)
        serializer.save()
        depois = self._campos(serializer.instance)
        mudou = [c for c in self.CAMPOS_AUDITADOS if antes[c] != depois[c]]
        if mudou:
            self.auditar(
                RegistroAuditoria.Acao.ALTEROU,
                serializer.instance,
                {"antes": {c: antes[c] for c in mudou}, "depois": {c: depois[c] for c in mudou}},
            )


class ClienteVisibilidadeViewSet(viewsets.ModelViewSet):
    queryset = ClienteVisibilidade.objects.select_related("cliente").prefetch_related("usuarios")
    serializer_class = ClienteVisibilidadeSerializer
    permission_classes = [IsAdminOrReadOnly]
    filterset_fields = ["cliente", "tipo"]

    def get_queryset(self):
        return filtrar_clientes_acessiveis(super().get_queryset(), self.request.user, "cliente__")


class ClienteInformacaoImportanteViewSet(AuditoriaMixin, viewsets.ModelViewSet):
    """🔒 Exclusivo Admin — substitui as antigas 'Notas internas'."""

    auditoria_tipo = "info_importante"
    queryset = ClienteInformacaoImportante.objects.select_related("cliente", "criado_por")
    serializer_class = ClienteInformacaoImportanteSerializer
    permission_classes = [IsAdmin]
    filter_backends = [DjangoFilterBackend, SearchFilter]
    filterset_fields = ["cliente"]
    search_fields = ["titulo", "texto"]

    def get_queryset(self):
        return filtrar_clientes_acessiveis(super().get_queryset(), self.request.user, "cliente__")

    def descrever(self, obj):
        return f"a informação importante '{obj.titulo}' do cliente {obj.cliente.nome}"

    def perform_create(self, serializer):
        serializer.save(criado_por=self.request.user)
        self.auditar(RegistroAuditoria.Acao.CRIOU, serializer.instance)
