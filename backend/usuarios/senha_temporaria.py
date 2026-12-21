from datetime import timedelta

from django.utils import timezone
from rest_framework.exceptions import PermissionDenied
from rest_framework_simplejwt.authentication import JWTAuthentication

# Únicas rotas que quem ainda está com a senha temporária pode usar.
ROTAS_LIBERADAS_SENHA_TEMPORARIA = ("/api/usuarios/me/", "/api/usuarios/trocar-senha/")


class JWTSenhaEmDia(JWTAuthentication):
    """
    Igual ao JWT padrão, mas quem ainda tem a senha temporária (`deve_trocar_senha`) só alcança
    `me` e `trocar-senha`; o resto da API responde 403 até a senha definitiva ser escolhida.
    Fica aqui, e não em cada permission, para valer também nas views com `permission_classes` próprio.
    """

    def authenticate(self, request):
        resultado = super().authenticate(request)
        if resultado is None:
            return None
        usuario, _token = resultado
        if usuario.deve_trocar_senha and request.path not in ROTAS_LIBERADAS_SENHA_TEMPORARIA:
            raise PermissionDenied("Troque a senha temporária para continuar.")
        self.marcar_presenca(usuario)
        return resultado

    @staticmethod
    def marcar_presenca(usuario):
        # No máximo 1 gravação por minuto por pessoa, para não pesar em cada requisição.
        agora = timezone.now()
        if usuario.ultimo_acesso is None or agora - usuario.ultimo_acesso > timedelta(minutes=1):
            type(usuario).objects.filter(pk=usuario.pk).update(ultimo_acesso=agora)
