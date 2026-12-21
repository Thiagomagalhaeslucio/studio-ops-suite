from datetime import date

from django.db.models import Avg, Count, DurationField, ExpressionWrapper, F, Q
from django.db.models.functions import TruncMonth
from django.utils import timezone
from rest_framework import permissions, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response

from django_filters import rest_framework as filters
from django_filters.rest_framework import DjangoFilterBackend

from auditoria.registro import AuditoriaMixin
from clientes.visibilidade import filtrar_clientes_acessiveis
from config.busca import SearchFilterSemAcento

from .models import Conteudo
from .serializers import ConteudoSerializer


class ConteudoFilter(filters.FilterSet):
    publicado_desde = filters.DateFilter(field_name="data_publicacao", lookup_expr="gte")
    publicado_ate = filters.DateFilter(field_name="data_publicacao", lookup_expr="lte")
    # Tabela/Kanban: esconde o que foi publicado antes da data, mas mantém os sem data.
    recentes_desde = filters.DateFilter(method="filtrar_recentes")

    def filtrar_recentes(self, queryset, name, value):
        return queryset.filter(Q(data_publicacao__isnull=True) | Q(data_publicacao__gte=value))

    class Meta:
        model = Conteudo
        fields = ["cliente", "status", "formato", "responsavel", "veiculacao"]


class ConteudoViewSet(AuditoriaMixin, viewsets.ModelViewSet):
    """
    Visão unificada de Conteúdos (Kanban/Tabela/Calendário no front consomem
    este mesmo endpoint, só mudando a forma de agrupar/exibir os dados).
    """

    auditoria_tipo = "conteudo"
    queryset = Conteudo.objects.select_related("cliente", "responsavel", "legenda", "edicao")
    serializer_class = ConteudoSerializer
    permission_classes = [permissions.IsAuthenticated]
    filter_backends = [DjangoFilterBackend, SearchFilterSemAcento]
    filterset_class = ConteudoFilter
    search_fields = ["tema", "cliente__nome"]  # pesquisa sem acento nem maiúscula

    def get_queryset(self):
        return filtrar_clientes_acessiveis(super().get_queryset(), self.request.user, "cliente__")

    def descrever(self, obj):
        return f"o conteúdo '{obj.tema}' do cliente {obj.cliente.nome}"

    @action(detail=False, methods=["get"], url_path="metricas/tempo-medio")
    def tempo_medio(self, request):
        """
        Tempo médio de produção em dias (data_entrega - data_inicio).
        Só conta conteúdos com as duas datas e entrega >= início; o mês
        (?mes=AAAA-MM) é o de data_entrega. Filtro opcional ?cliente=<id>.
        """
        qs = self.get_queryset().filter(
            data_inicio__isnull=False,
            data_entrega__isnull=False,
            data_entrega__gte=F("data_inicio"),
        )

        cliente = request.query_params.get("cliente")
        if cliente:
            if not cliente.isdigit():
                raise ValidationError({"cliente": "Informe o id do cliente."})
            qs = qs.filter(cliente_id=int(cliente))

        mes = request.query_params.get("mes")
        if mes:
            try:
                ano, numero = (int(parte) for parte in mes.split("-"))
                if not 1 <= numero <= 12:
                    raise ValueError
            except ValueError:
                raise ValidationError({"mes": "Use o formato AAAA-MM."})
            qs = qs.filter(data_entrega__year=ano, data_entrega__month=numero)

        resultado = qs.aggregate(
            media=Avg(ExpressionWrapper(F("data_entrega") - F("data_inicio"), output_field=DurationField())),
            quantidade=Count("id"),
        )
        media = resultado["media"]
        return Response(
            {
                "tempo_medio_dias": round(media.total_seconds() / 86400, 1) if media is not None else None,
                "quantidade": resultado["quantidade"],
            }
        )

    @action(detail=False, methods=["get"], url_path="metricas/historico")
    def historico(self, request):
        """
        Histórico de produção mês a mês, do mais antigo ao mês atual (?meses=12,
        de 1 a 60). O mês é o de data_publicacao; conteúdo sem data fica de fora.
        publicados = programados com data já passada; atrasados = data passou e não
        foi aprovado nem programado. Filtro opcional ?cliente=<id>. Meses vazios vêm com zeros.
        """
        meses = request.query_params.get("meses", "12")
        if not meses.isdigit() or not 1 <= int(meses) <= 60:
            raise ValidationError({"meses": "Informe um número de 1 a 60."})
        meses = int(meses)

        qs = self.get_queryset().filter(data_publicacao__isnull=False)
        cliente = request.query_params.get("cliente")
        if cliente:
            if not cliente.isdigit():
                raise ValidationError({"cliente": "Informe o id do cliente."})
            qs = qs.filter(cliente_id=int(cliente))

        hoje = timezone.localdate()
        indice_atual = hoje.year * 12 + hoje.month - 1
        primeiro = date((indice_atual - meses + 1) // 12, (indice_atual - meses + 1) % 12 + 1, 1)
        proximo = date((indice_atual + 1) // 12, (indice_atual + 1) % 12 + 1, 1)
        qs = qs.filter(data_publicacao__gte=primeiro, data_publicacao__lt=proximo)

        aprovado = Q(status=Conteudo.Status.APROVADO)
        # Programado com data já passada é o que foi publicado; Aprovado e Programado não contam como atrasado.
        programado = Q(status=Conteudo.Status.PROGRAMADO)
        pendente = ~Q(status__in=[Conteudo.Status.APROVADO, Conteudo.Status.PROGRAMADO])
        passou = Q(data_publicacao__lt=hoje)
        linhas = (
            qs.annotate(mes=TruncMonth("data_publicacao"))
            .values("mes")
            .annotate(
                total=Count("id"),
                aprovados=Count("id", filter=aprovado),
                publicados=Count("id", filter=programado & passou),
                atrasados=Count("id", filter=pendente & passou),
            )
        )
        por_mes = {linha["mes"]: linha for linha in linhas}

        resultado = []
        for indice in range(indice_atual - meses + 1, indice_atual + 1):
            mes = date(indice // 12, indice % 12 + 1, 1)
            linha = por_mes.get(mes, {})
            resultado.append(
                {
                    "mes": mes.strftime("%Y-%m"),
                    "total": linha.get("total", 0),
                    "aprovados": linha.get("aprovados", 0),
                    "publicados": linha.get("publicados", 0),
                    "atrasados": linha.get("atrasados", 0),
                }
            )
        return Response({"meses": resultado})

    @action(detail=False, methods=["get"], url_path="metricas/resumo")
    def resumo(self, request):
        """
        Números do Dashboard sem baixar a lista inteira: total, contagem por status, veiculação
        (sem data / programado = hoje ou depois / publicado = data passada) e os 5 conteúdos criados por último.
        """
        qs = self.get_queryset()
        hoje = timezone.localdate()
        por_status = {chave: 0 for chave, _ in Conteudo.Status.choices}
        for item in qs.order_by().values("status").annotate(n=Count("id")):
            por_status[item["status"]] = item["n"]
        veiculacao = qs.order_by().aggregate(
            nao_programado=Count("id", filter=Q(data_publicacao__isnull=True)),
            programado=Count("id", filter=Q(data_publicacao__gte=hoje)),
            publicado=Count("id", filter=Q(data_publicacao__lt=hoje)),
        )
        recentes = qs.order_by("-criado_em", "-id")[:5]
        return Response(
            {
                "total": sum(por_status.values()),
                "por_status": por_status,
                "veiculacao": veiculacao,
                "recentes": self.get_serializer(recentes, many=True).data,
            }
        )
