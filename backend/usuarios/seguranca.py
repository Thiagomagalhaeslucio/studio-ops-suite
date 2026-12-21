from rest_framework import permissions, status
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.token_blacklist.models import BlacklistedToken, OutstandingToken
from rest_framework_simplejwt.tokens import RefreshToken


def revogar_sessoes(usuario):
    """Invalida todos os refresh tokens da pessoa (troca de senha, desativação): quem roubou um token perde o acesso."""
    for token in OutstandingToken.objects.filter(user=usuario):
        BlacklistedToken.objects.get_or_create(token=token)


class LogoutView(APIView):
    """POST /api/auth/logout/ {refresh}: coloca o refresh token na lista de bloqueados (sair de verdade)."""

    permission_classes = [permissions.AllowAny]
    authentication_classes = []
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "logout"

    def post(self, request):
        try:
            RefreshToken(str(request.data.get("refresh", ""))).blacklist()
        except TokenError:
            pass  # já expirado ou bloqueado: o resultado é o mesmo
        return Response(status=status.HTTP_204_NO_CONTENT)
