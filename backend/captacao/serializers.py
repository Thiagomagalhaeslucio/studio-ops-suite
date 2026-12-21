from rest_framework import serializers

from clientes.visibilidade import validar_cliente_acessivel

from .models import CaptacaoCriterio, CaptacaoItem, CaptacaoItemCheck, CaptacaoSessao


class CaptacaoCriterioSerializer(serializers.ModelSerializer):
    class Meta:
        model = CaptacaoCriterio
        fields = ["id", "nome", "ordem", "ativo"]


class CaptacaoItemCheckSerializer(serializers.ModelSerializer):
    class Meta:
        model = CaptacaoItemCheck
        fields = ["id", "criterio", "criterio_nome", "estado"]
        read_only_fields = ["criterio_nome"]


class CaptacaoItemSerializer(serializers.ModelSerializer):
    checks = CaptacaoItemCheckSerializer(many=True, required=False)

    class Meta:
        model = CaptacaoItem
        fields = ["id", "sessao", "tema_video", "formato", "ordem", "conteudo", "checks"]
        read_only_fields = ["conteudo"]

    def validate_sessao(self, sessao):
        validar_cliente_acessivel(self.context, sessao.cliente)
        return sessao

    def _salvar_checks(self, item, checks):
        for check in checks:
            estado = check.get("estado", CaptacaoItemCheck.Estado.PENDENTE)
            existente = CaptacaoItemCheck.objects.filter(item=item, criterio=check["criterio"]).first()
            if existente:
                # Só o estado muda; o nome guardado do critério continua o de quando foi criado.
                existente.estado = estado
                existente.save(update_fields=["estado"])
            else:
                CaptacaoItemCheck.objects.create(item=item, criterio=check["criterio"], estado=estado)

    def create(self, validated_data):
        checks = validated_data.pop("checks", [])
        item = CaptacaoItem.objects.create(**validated_data)
        self._salvar_checks(item, checks)
        return item

    def update(self, instance, validated_data):
        checks = validated_data.pop("checks", None)
        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        instance.save()
        if checks is not None:
            self._salvar_checks(instance, checks)
        return instance


class CaptacaoSessaoSerializer(serializers.ModelSerializer):
    itens = CaptacaoItemSerializer(many=True, required=False)
    quantidade_conteudos = serializers.ReadOnlyField()

    class Meta:
        model = CaptacaoSessao
        fields = [
            "id", "cliente", "responsavel", "titulo", "data_captacao",
            "observacoes", "duracao_segundos", "quantidade_conteudos", "itens", "criado_em",
            "status", "aprovado_por", "aprovado_em",
        ]
        # Aprovar só pelo endpoint POST /api/captacao/{id}/aprovar/ (exige ADM).
        read_only_fields = ["status", "aprovado_por", "aprovado_em"]

    def validate_cliente(self, cliente):
        return validar_cliente_acessivel(self.context, cliente)

    def validate_responsavel(self, responsavel):
        """Qualquer um da equipe pode virar responsável, mas só contas ativas. Manter quem já era passa."""
        if responsavel is None or responsavel.is_active:
            return responsavel
        if self.instance is not None and self.instance.responsavel_id == responsavel.pk:
            return responsavel
        raise serializers.ValidationError("Esse usuário está desativado e não pode ser o responsável.")
