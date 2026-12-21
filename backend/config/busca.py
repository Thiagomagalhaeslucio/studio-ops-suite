import unicodedata
from collections import defaultdict

from rest_framework.filters import SearchFilter


def normalizar(texto):
    """Minúsculas e sem acento: "Café" e "CAFE" viram "cafe"."""
    sem_acento = unicodedata.normalize("NFD", str(texto)).encode("ascii", "ignore").decode("ascii")
    return sem_acento.casefold()


class SearchFilterSemAcento(SearchFilter):
    """
    Igual ao SearchFilter do DRF (todas as palavras precisam aparecer, em qualquer um dos `search_fields`),
    mas ignora acento e maiúscula. A comparação é feita no Django, sem extensão `unaccent` no Postgres
    (não precisa de migration nem de permissão extra no banco). Só estreita o queryset que a view já montou,
    então filtros e regras de visibilidade continuam valendo.
    """

    def filter_queryset(self, request, queryset, view):
        campos = [c.lstrip("^=@$") for c in (self.get_search_fields(view, request) or [])]
        termos = [normalizar(t) for t in self.get_search_terms(request)]
        if not campos or not termos:
            return queryset

        textos = defaultdict(list)  # pk -> textos dos campos (uma captação tem vários temas = várias linhas)
        for pk, *valores in queryset.order_by().values_list("pk", *campos):
            textos[pk].extend(normalizar(v) for v in valores if v)

        achados = [pk for pk, ts in textos.items() if all(any(t in x for x in ts) for t in termos)]
        return queryset.filter(pk__in=achados)
