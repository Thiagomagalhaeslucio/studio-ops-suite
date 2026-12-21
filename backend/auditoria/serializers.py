from rest_framework import serializers

from .models import RegistroAuditoria


class RegistroAuditoriaSerializer(serializers.ModelSerializer):
    class Meta:
        model = RegistroAuditoria
        fields = ["id", "usuario", "acao", "tipo", "objeto_id", "descricao", "detalhes", "ip", "criado_em"]
        read_only_fields = fields
