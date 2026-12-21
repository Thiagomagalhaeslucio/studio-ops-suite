from rest_framework import serializers

from clientes.visibilidade import validar_cliente_acessivel

from .models import Conteudo, ConteudoLegenda, ConteudoMidia


class ConteudoMidiaSerializer(serializers.ModelSerializer):
    class Meta:
        model = ConteudoMidia
        fields = ["id", "arquivo", "tipo"]


class ConteudoLegendaSerializer(serializers.ModelSerializer):
    class Meta:
        model = ConteudoLegenda
        fields = ["texto", "status"]


class ConteudoSerializer(serializers.ModelSerializer):
    legenda = ConteudoLegendaSerializer(required=False)
    # Só na criação: já coloca o conteúdo na Fila de Edições (primeira tag).
    ir_para_fila = serializers.BooleanField(write_only=True, required=False, default=False)
    na_fila = serializers.SerializerMethodField()

    class Meta:
        model = Conteudo
        fields = [
            "id", "cliente", "tema", "tipo", "formato", "veiculacao", "status",
            "data_publicacao", "hora_publicacao", "turno", "responsavel",
            "modo_aprovacao", "aviso", "data_inicio", "data_entrega",
            "legenda", "criado_em", "ir_para_fila", "na_fila",
        ]

    def get_na_fila(self, obj):
        return hasattr(obj, "edicao")

    def validate_cliente(self, cliente):
        return validar_cliente_acessivel(self.context, cliente)

    def create(self, validated_data):
        from fila_edicao.models import ConteudoEdicao, FilaEdicaoTag

        legenda = validated_data.pop("legenda", None)
        ir_para_fila = validated_data.pop("ir_para_fila", False)
        conteudo = Conteudo.objects.create(**validated_data)

        if ir_para_fila:
            ConteudoEdicao.objects.create(conteudo=conteudo, tag_edicao=FilaEdicaoTag.primeira())

        if legenda is not None:
            ConteudoLegenda.objects.create(conteudo=conteudo, **legenda)

        return conteudo

    def update(self, instance, validated_data):
        from fila_edicao.models import ConteudoEdicao, FilaEdicaoTag

        ir_para_fila = validated_data.pop("ir_para_fila", False)
        if ir_para_fila and not hasattr(instance, "edicao"):
            ConteudoEdicao.objects.create(conteudo=instance, tag_edicao=FilaEdicaoTag.primeira())
        legenda = validated_data.pop("legenda", None)

        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        instance.save()

        if legenda is not None:
            if hasattr(instance, "legenda"):
                instance.legenda.delete()
            ConteudoLegenda.objects.create(conteudo=instance, **legenda)

        return instance
