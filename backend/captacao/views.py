from django.db import transaction
from django_filters.rest_framework import DjangoFilterBackend
from django.utils import timezone
from rest_framework import permissions, status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from auditoria.models import RegistroAuditoria
from auditoria.registro import AuditoriaMixin
from clientes.visibilidade import filtrar_clientes_acessiveis
from config.busca import SearchFilterSemAcento
from conteudos.models import Conteudo
from notificacoes.servicos import notificar
from fila_edicao.models import ConteudoEdicao, FilaEdicaoTag
from usuarios.permissions import IsAdmin, IsAdminOrReadOnly

from .models import CaptacaoCriterio, CaptacaoItem, CaptacaoSessao
from .serializers import CaptacaoCriterioSerializer, CaptacaoItemSerializer, CaptacaoSessaoSerializer


class CaptacaoCriterioViewSet(AuditoriaMixin, viewsets.ModelViewSet):
    """Critérios do checklist: todos leem, somente admins alteram."""

    auditoria_tipo = "criterio"
    queryset = CaptacaoCriterio.objects.all()
    serializer_class = CaptacaoCriterioSerializer
    permission_classes = [IsAdminOrReadOnly]
    pagination_class = None

    def descrever(self, obj):
        return f"o critério '{obj.nome}' da captação"

    def perform_destroy(self, instance):
        if instance.checks.exists():
            self.auditar(RegistroAuditoria.Acao.APAGOU, instance)
            instance.ativo = False
            instance.save(update_fields=["ativo"])
        else:
            super().perform_destroy(instance)


class CaptacaoSessaoViewSet(AuditoriaMixin, viewsets.ModelViewSet):
    """Alimenta tanto a lista geral 'Captações' quanto a sub-aba dentro do cliente (filtrando por ?cliente=)."""

    auditoria_tipo = "captacao"
    queryset = CaptacaoSessao.objects.select_related("cliente", "responsavel").prefetch_related("itens__checks")
    serializer_class = CaptacaoSessaoSerializer
    permission_classes = [permissions.IsAuthenticated]
    filter_backends = [DjangoFilterBackend, SearchFilterSemAcento]
    filterset_fields = ["cliente", "responsavel", "status"]
    search_fields = ["titulo", "cliente__nome", "itens__tema_video"]  # pesquisa por tema do vídeo (sem acento) na lista

    def get_queryset(self):
        return filtrar_clientes_acessiveis(super().get_queryset(), self.request.user, "cliente__")

    def descrever(self, obj):
        return f"a captação de {obj.data_captacao:%d/%m/%Y} do cliente {obj.cliente.nome}"

    @action(detail=True, methods=["post"], permission_classes=[IsAdmin])
    def aprovar(self, request, pk=None):
        """
        ADM aprova a captação: cada tema vira um Conteudo do cliente (status
        rascunho, sem data); só os de formato vídeo entram na Fila de Edições
        na primeira tag (foto não passa por edição).
        Itens que já têm conteúdo vinculado não são duplicados.
        """
        sessao = self.get_object()
        if sessao.status == CaptacaoSessao.Status.APROVADA:
            return Response({"detail": "Esta captação já foi aprovada."}, status=status.HTTP_400_BAD_REQUEST)

        with transaction.atomic():
            tag_inicial = FilaEdicaoTag.primeira()
            for item in sessao.itens.filter(conteudo__isnull=True):
                conteudo = Conteudo.objects.create(
                    cliente=sessao.cliente,
                    tema=item.tema_video,
                    responsavel=sessao.responsavel,
                )
                if item.formato == CaptacaoItem.Formato.VIDEO:
                    ConteudoEdicao.objects.create(conteudo=conteudo, tag_edicao=tag_inicial)
                item.conteudo = conteudo
                item.save(update_fields=["conteudo"])

            sessao.status = CaptacaoSessao.Status.APROVADA
            sessao.aprovado_por = request.user
            sessao.aprovado_em = timezone.now()
            sessao.save(update_fields=["status", "aprovado_por", "aprovado_em"])

        self.auditar(RegistroAuditoria.Acao.APROVOU, sessao)
        if sessao.responsavel and sessao.responsavel != request.user:
            notificar(
                sessao.responsavel,
                "captacao_aprovada",
                f"A captação de {sessao.data_captacao:%d/%m/%Y} do cliente {sessao.cliente.nome} foi aprovada.",
                "/captacao",
            )
        sessao.refresh_from_db()
        return Response(self.get_serializer(sessao).data)


class CaptacaoItemViewSet(viewsets.ModelViewSet):
    queryset = CaptacaoItem.objects.select_related("sessao").prefetch_related("checks")
    serializer_class = CaptacaoItemSerializer
    permission_classes = [permissions.IsAuthenticated]
    filterset_fields = ["sessao"]

    def get_queryset(self):
        return filtrar_clientes_acessiveis(super().get_queryset(), self.request.user, "sessao__cliente__")

    @action(detail=True, methods=["post"], url_path="adicionar-conteudo")
    def adicionar_conteudo(self, request, pk=None):
        """Puxa só este vídeo da captação para os Conteúdos do cliente (sem data, rascunho)."""
        item = self.get_object()
        if item.conteudo_id:
            return Response({"detail": "Este vídeo já foi adicionado ao conteúdo."}, status=status.HTTP_400_BAD_REQUEST)

        with transaction.atomic():
            conteudo = Conteudo.objects.create(
                cliente=item.sessao.cliente,
                tema=item.tema_video,
                responsavel=item.sessao.responsavel,
            )
            item.conteudo = conteudo
            item.save(update_fields=["conteudo"])
        return Response(self.get_serializer(item).data, status=status.HTTP_201_CREATED)
