from django.conf import settings
from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.contrib.auth.tokens import default_token_generator
from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.mail import send_mail
from django.utils.encoding import force_bytes, force_str
from django.utils.http import urlsafe_base64_decode, urlsafe_base64_encode
from rest_framework import permissions, serializers, status
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from .bloqueio import limpar_bloqueio
from .seguranca import revogar_sessoes


class EsqueciSenhaSerializer(serializers.Serializer):
    email = serializers.EmailField()


class RedefinirSenhaSerializer(serializers.Serializer):
    uid = serializers.CharField()
    token = serializers.CharField()
    nova_senha = serializers.CharField(write_only=True)


class EsqueciSenhaView(APIView):
    """
    POST /api/auth/senha/esqueci/ {email}: manda por e-mail um link para
    escolher a senha nova. Responde sempre 200, exista ou não o e-mail,
    para não revelar quem tem conta.
    """

    permission_classes = [permissions.AllowAny]
    authentication_classes = []
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "senha"

    def post(self, request):
        serializer = EsqueciSenhaSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        email = serializer.validated_data["email"]

        usuario = get_user_model().objects.filter(email__iexact=email, is_active=True).first()
        if usuario:
            uid = urlsafe_base64_encode(force_bytes(usuario.pk))
            token = default_token_generator.make_token(usuario)
            link = f"{settings.FRONTEND_URL}/redefinir-senha?uid={uid}&token={token}"
            send_mail(
                "Lumen Studio — redefinição de senha",
                (
                    f"Olá, {usuario.get_full_name() or usuario.username}.\n\n"
                    f"Para escolher uma senha nova, acesse o link abaixo:\n{link}\n\n"
                    "O link vale por pouco tempo e só pode ser usado uma vez. "
                    "Se não foi você quem pediu, ignore este e-mail."
                ),
                settings.DEFAULT_FROM_EMAIL,
                [usuario.email],
            )
        return Response({"detail": "Se o e-mail estiver cadastrado, enviamos o link para redefinir a senha."})


class RedefinirSenhaView(APIView):
    """POST /api/auth/senha/redefinir/ {uid, token, nova_senha}: grava a senha nova se o link ainda for válido."""

    permission_classes = [permissions.AllowAny]
    authentication_classes = []
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "senha"

    def post(self, request):
        serializer = RedefinirSenhaSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        dados = serializer.validated_data

        try:
            usuario = get_user_model().objects.get(pk=force_str(urlsafe_base64_decode(dados["uid"])), is_active=True)
        except (TypeError, ValueError, OverflowError, get_user_model().DoesNotExist):
            usuario = None

        if usuario is None or not default_token_generator.check_token(usuario, dados["token"]):
            return Response({"detail": "Link inválido ou expirado."}, status=status.HTTP_400_BAD_REQUEST)

        try:
            validate_password(dados["nova_senha"], usuario)
        except DjangoValidationError as erro:
            return Response({"nova_senha": list(erro.messages)}, status=status.HTTP_400_BAD_REQUEST)

        usuario.set_password(dados["nova_senha"])
        usuario.deve_trocar_senha = False
        usuario.save(update_fields=["password", "deve_trocar_senha"])
        revogar_sessoes(usuario)
        limpar_bloqueio(usuario)  # quem prova ser dono do e-mail também sai do bloqueio por senha errada
        return Response({"detail": "Senha alterada. Entre com a senha nova."})
