from rest_framework import serializers

from .models import Notificacao, Tarefa


class NotificacaoSerializer(serializers.ModelSerializer):
    class Meta:
        model = Notificacao
        fields = ["id", "tipo", "texto", "link", "lida", "lida_em", "criada_em"]
        read_only_fields = fields


class TarefaSerializer(serializers.ModelSerializer):
    class Meta:
        model = Tarefa
        fields = [
            "id", "titulo", "descricao", "responsavel", "criado_por", "cliente",
            "prazo", "concluida", "concluida_em", "criada_em",
        ]
        read_only_fields = ["criado_por", "concluida", "concluida_em", "criada_em"]
