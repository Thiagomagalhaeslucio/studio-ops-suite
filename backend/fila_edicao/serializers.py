from rest_framework import serializers

from .models import ConteudoEdicao, FilaEdicaoTag


class FilaEdicaoTagSerializer(serializers.ModelSerializer):
    class Meta:
        model = FilaEdicaoTag
        fields = ["id", "nome", "ordem"]


class ConteudoEdicaoSerializer(serializers.ModelSerializer):
    cliente = serializers.IntegerField(source="conteudo.cliente_id", read_only=True)  # Desempenho agrupa vídeos entregues por cliente

    class Meta:
        model = ConteudoEdicao
        fields = [
            "id", "conteudo", "tag_edicao", "editor_responsavel",
            "prioridade", "prazo", "observacoes", "link", "aviso", "atualizado_em", "pronto_em", "cliente",
        ]
        read_only_fields = ["pronto_em", "cliente"]  # quem marca é o model, ao entrar em "Pronto!"
