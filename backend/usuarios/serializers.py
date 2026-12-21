from django.contrib.auth.password_validation import validate_password
from rest_framework import serializers

from .models import Usuario


CAMPOS_SO_ADMIN = ("ultimo_acesso", "online", "bloqueado", "bloqueado_ate")


class UsuarioSerializer(serializers.ModelSerializer):
    """
    Leitura de qualquer conta e edição pelo Admin (nome, e-mail e papel). `is_active` só muda pelas rotas
    desativar/restaurar. Presença e bloqueio só aparecem para o Admin (e cada um vê os da própria conta).
    """

    online = serializers.BooleanField(read_only=True)
    bloqueado = serializers.BooleanField(read_only=True)

    class Meta:
        model = Usuario
        fields = [
            "id", "first_name", "last_name", "email", "papel", "is_active", "deve_trocar_senha",
            "ultimo_acesso", "online", "bloqueado", "bloqueado_ate",
        ]
        read_only_fields = ["id", "is_active", "deve_trocar_senha", "ultimo_acesso", "bloqueado_ate"]

    def to_representation(self, instance):
        dados = super().to_representation(instance)
        request = self.context.get("request")
        if request is not None and not (request.user.is_admin or request.user.pk == instance.pk):
            for campo in CAMPOS_SO_ADMIN:
                dados.pop(campo, None)
        return dados

    def validate_email(self, valor):
        valor = valor.strip()
        if Usuario.objects.filter(email__iexact=valor).exclude(pk=self.instance.pk if self.instance else None).exists():
            raise serializers.ValidationError("Já existe uma conta com este e-mail.")
        return valor

    def validate_papel(self, valor):
        if self.instance and valor != self.instance.papel:
            if self.context["request"].user.pk == self.instance.pk:
                raise serializers.ValidationError("Você não pode mudar o seu próprio papel.")
        return valor

    def update(self, instance, validated_data):
        if "email" in validated_data:
            instance.username = validated_data["email"][:150]  # o username acompanha o e-mail (como no cadastro)
        return super().update(instance, validated_data)


class PerfilSerializer(UsuarioSerializer):
    """Funcionário editando a própria conta: só nome e sobrenome (e-mail e papel são do Admin)."""

    class Meta(UsuarioSerializer.Meta):
        read_only_fields = UsuarioSerializer.Meta.read_only_fields + ["email", "papel"]


class UsuarioCreateSerializer(serializers.ModelSerializer):
    """Cadastro pelo Admin: a senha é gerada pelo sistema e vai só por e-mail, nunca pela API."""

    class Meta:
        model = Usuario
        fields = ["id", "first_name", "last_name", "email", "papel"]
        extra_kwargs = {
            "first_name": {"required": True, "allow_blank": False},
            "last_name": {"required": True, "allow_blank": False},
        }

    def validate_email(self, valor):
        valor = valor.strip()
        if Usuario.objects.filter(email__iexact=valor).exists():
            raise serializers.ValidationError("Já existe uma conta com este e-mail.")
        return valor


class AlterarEmailSerializer(serializers.Serializer):
    senha_atual = serializers.CharField(write_only=True)
    novo_email = serializers.EmailField()

    def validate_senha_atual(self, valor):
        if not self.context["request"].user.check_password(valor):
            raise serializers.ValidationError("Senha atual incorreta.")
        return valor

    def validate_novo_email(self, valor):
        valor = valor.strip()
        usuario = self.context["request"].user
        if Usuario.objects.filter(email__iexact=valor).exclude(pk=usuario.pk).exists():
            raise serializers.ValidationError("Já existe uma conta com este e-mail.")
        return valor


class TrocarSenhaSerializer(serializers.Serializer):
    senha_atual = serializers.CharField(write_only=True)
    nova_senha = serializers.CharField(write_only=True)

    def validate_senha_atual(self, valor):
        if not self.context["request"].user.check_password(valor):
            raise serializers.ValidationError("Senha atual incorreta.")
        return valor

    def validate(self, dados):
        usuario = self.context["request"].user
        if dados["nova_senha"] == dados["senha_atual"]:
            raise serializers.ValidationError({"nova_senha": ["A senha nova precisa ser diferente da atual."]})
        validate_password(dados["nova_senha"], usuario)
        return dados
