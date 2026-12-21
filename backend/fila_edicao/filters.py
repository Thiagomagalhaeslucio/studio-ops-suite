import django_filters

from .models import ConteudoEdicao, FilaEdicaoTag


class ConteudoEdicaoFilter(django_filters.FilterSet):
    """
    `?pronto=false` esconde os itens já finalizados (tag "Pronto!") e
    `?pronto=true` lista só eles (histórico). Sem o parâmetro, vem tudo.
    """

    pronto = django_filters.BooleanFilter(method="filtrar_pronto")

    class Meta:
        model = ConteudoEdicao
        fields = ["conteudo__cliente", "editor_responsavel", "prioridade", "tag_edicao"]

    def filtrar_pronto(self, queryset, name, value):
        if value:
            return queryset.filter(tag_edicao__nome=FilaEdicaoTag.NOME_FINAL)
        return queryset.exclude(tag_edicao__nome=FilaEdicaoTag.NOME_FINAL)
