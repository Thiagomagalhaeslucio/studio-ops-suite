from rest_framework import serializers

from .models import (
    Cliente,
    ClienteContrato,
    ClienteInformacaoImportante,
    ClienteRede,
    ClienteRegraRecorrente,
    ClienteVisibilidade,
    ClienteWhatsapp,
)


class ClienteRedeSerializer(serializers.ModelSerializer):
    # Gravável para que o PATCH atualize a rede existente em vez de recriar.
    id = serializers.IntegerField(required=False)

    class Meta:
        model = ClienteRede
        fields = ["id", "rede", "link"]


class ClienteWhatsappSerializer(serializers.ModelSerializer):
    id = serializers.IntegerField(required=False)

    class Meta:
        model = ClienteWhatsapp
        fields = ["id", "numero", "rotulo", "principal"]


class ClienteRegraRecorrenteSerializer(serializers.ModelSerializer):
    class Meta:
        model = ClienteRegraRecorrente
        fields = ["id", "tipo", "dia_semana", "data_inicio", "data_fim", "label"]


class ClienteSerializer(serializers.ModelSerializer):
    """Serializer padrão — usado por Funcionário e Admin. NÃO expõe contrato nem informações importantes."""

    redes = ClienteRedeSerializer(many=True, required=False)
    regras_recorrentes = ClienteRegraRecorrenteSerializer(many=True, required=False)
    whatsapps = ClienteWhatsappSerializer(many=True, required=False)

    class Meta:
        model = Cliente
        fields = [
            "id", "nome", "apelido", "segmento", "status", "whatsapps", "email",
            "cpf_cnpj", "estado", "cidade", "origem", "fuso_horario",
            "programacao_automatica_beta", "cor",
            "redes", "regras_recorrentes", "criado_em", "excluido_em",
        ]
        read_only_fields = ["excluido_em"]
        extra_kwargs = {
            # E-mail e WhatsApp deixaram de ser obrigatórios (pedido do usuário).
            "email": {"required": False},
        }

    def _salvar_relacionados(self, instance, field_name, serializer_class):
        dados = self.validated_data.get(field_name, [])
        manager = getattr(instance, field_name)
        ids_recebidos = []

        for item in dados:
            item_id = item.get("id")
            if item_id:
                rel = manager.filter(id=item_id).first()
                if rel is not None:
                    serializer = serializer_class(rel, data=item, partial=True)
                    serializer.is_valid(raise_exception=True)
                    rel_obj = serializer.save()
                    ids_recebidos.append(rel_obj.id)
                    continue
            serializer = serializer_class(data=item)
            serializer.is_valid(raise_exception=True)
            rel_obj = serializer.save(cliente=instance)
            ids_recebidos.append(rel_obj.id)

        existentes = list(manager.exclude(id__in=ids_recebidos))
        for rel in existentes:
            rel.delete()

    def create(self, validated_data):
        redes = validated_data.pop("redes", [])
        regras = validated_data.pop("regras_recorrentes", [])
        whatsapps = validated_data.pop("whatsapps", [])
        cliente = Cliente.objects.create(**validated_data)

        for item in redes:
            ClienteRede.objects.create(cliente=cliente, **item)
        for item in regras:
            ClienteRegraRecorrente.objects.create(cliente=cliente, **item)
        for item in whatsapps:
            ClienteWhatsapp.objects.create(cliente=cliente, **item)
        return cliente

    def update(self, instance, validated_data):
        redes = validated_data.pop("redes", None)
        regras = validated_data.pop("regras_recorrentes", None)
        whatsapps = validated_data.pop("whatsapps", None)

        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        instance.save()

        if redes is not None:
            self._salvar_relacionados(instance, "redes", ClienteRedeSerializer)
        if regras is not None:
            self._salvar_relacionados(instance, "regras_recorrentes", ClienteRegraRecorrenteSerializer)
        if whatsapps is not None:
            self._salvar_relacionados(instance, "whatsapps", ClienteWhatsappSerializer)
        return instance


class ClienteContratoSerializer(serializers.ModelSerializer):
    """🔒 Só exposto em endpoints protegidos por IsAdmin."""

    class Meta:
        model = ClienteContrato
        fields = ["id", "cliente", "valor", "inicio", "fim", "arquivo_url"]


class ClienteInformacaoImportanteSerializer(serializers.ModelSerializer):
    class Meta:
        model = ClienteInformacaoImportante
        fields = ["id", "cliente", "titulo", "texto", "criado_por", "criado_em"]
        read_only_fields = ["criado_por", "criado_em"]


class ClienteVisibilidadeSerializer(serializers.ModelSerializer):
    class Meta:
        model = ClienteVisibilidade
        fields = ["id", "cliente", "tipo", "usuarios"]
