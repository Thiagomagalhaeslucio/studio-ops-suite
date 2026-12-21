from django_filters import rest_framework as filters
from rest_framework import viewsets
from rest_framework.filters import SearchFilter

from usuarios.permissions import IsAdmin

from .models import RegistroAuditoria
from .serializers import RegistroAuditoriaSerializer


class RegistroAuditoriaFilter(filters.FilterSet):
    desde = filters.DateFilter(field_name="criado_em", lookup_expr="date__gte")
    ate = filters.DateFilter(field_name="criado_em", lookup_expr="date__lte")

    class Meta:
        model = RegistroAuditoria
        fields = ["usuario", "acao", "tipo"]


class RegistroAuditoriaViewSet(viewsets.ReadOnlyModelViewSet):
    """🔒 Exclusivo Admin. Somente leitura: ninguém apaga registro pelo site."""

    queryset = RegistroAuditoria.objects.all()
    serializer_class = RegistroAuditoriaSerializer
    permission_classes = [IsAdmin]
    filter_backends = [filters.DjangoFilterBackend, SearchFilter]
    filterset_class = RegistroAuditoriaFilter
    search_fields = ["descricao"]
