from django.contrib.auth import get_user_model
from django.core.cache import cache
from rest_framework import status
from rest_framework.exceptions import AuthenticationFailed, Throttled
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework_simplejwt.exceptions import InvalidToken
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer
from rest_framework_simplejwt.views import TokenObtainPairView

from .bloqueio import limpar_bloqueio, minutos_restantes, registrar_falha

# E-mail que não existe não tem bloqueio de conta, então a falha só é auditada 1x por IP nesta janela:
# o que importa é saber que houve tentativa, não ter uma linha por tentativa (ataque encheria a tabela).
SEGUNDOS_JANELA_FALHA_DESCONHECIDA = 300
TAMANHO_MAXIMO_EMAIL_AUDITADO = 100


class EmailTokenObtainPairSerializer(TokenObtainPairSerializer):
    username_field = "email"

    def validate(self, attrs):
        email = attrs.get("email")
        password = attrs.get("password")

        if email and password:
            User = get_user_model()
            user = User.objects.filter(email__iexact=email).first()
            if user and user.check_password(password):
                attrs["username"] = user.get_username()

        return super().validate(attrs)


class EmailTokenObtainPairView(TokenObtainPairView):
    serializer_class = EmailTokenObtainPairSerializer
    # Limite por IP (além do bloqueio por conta): segura tentativa em massa e não deixa encher a Auditoria.
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "login"

    def throttled(self, request, wait):
        espera = f" Tente de novo em {int(wait) + 1} s." if wait else ""
        raise Throttled(wait, detail=f"Muitas tentativas de login.{espera}")

    @staticmethod
    def resposta_bloqueada(minutos):
        return Response(
            {
                "detail": f"Acesso bloqueado por erros de senha. Tente de novo em {minutos} min ou use "
                '"Esqueci a senha" para entrar agora.',
                "bloqueado": True,
                "minutos": minutos,
            },
            status=status.HTTP_429_TOO_MANY_REQUESTS,
        )

    def post(self, request, *args, **kwargs):
        # import aqui para evitar ciclo de importação no carregamento dos apps
        from auditoria.models import RegistroAuditoria
        from auditoria.registro import registrar

        dados = request.data if isinstance(request.data, dict) else {}  # corpo que não é objeto cai no 400 do serializer
        email = str(dados.get("email", "")).strip()
        # Só o que parece e-mail vai para o log: quem digita a senha no campo errado não a deixa gravada.
        email_log = email[:TAMANHO_MAXIMO_EMAIL_AUDITADO] if "@" in email and " " not in email else ""
        usuario = get_user_model().objects.filter(email__iexact=email, is_active=True).first()
        # Conta bloqueada: recusa até com a senha certa, senão o bloqueio não segura tentativa em massa.
        if usuario and usuario.bloqueado:
            return self.resposta_bloqueada(minutos_restantes(usuario))
        try:
            resposta = super().post(request, *args, **kwargs)
        except (AuthenticationFailed, InvalidToken):
            # conta que existe: toda falha conta (o bloqueio por senha errada limita o volume); desconhecida: 1x por IP
            if usuario or cache.add(
                f"audit_login_desconhecido:{request.META.get('REMOTE_ADDR')}", 1, SEGUNDOS_JANELA_FALHA_DESCONHECIDA
            ):
                registrar(
                    request,
                    RegistroAuditoria.Acao.LOGIN_FALHOU,
                    RegistroAuditoria.Tipo.SESSAO,
                    f"tentativa de login falhou para o e-mail {email_log or '(inválido ou vazio)'}",
                )
            if usuario:
                minutos = registrar_falha(request, usuario)
                if minutos:
                    return self.resposta_bloqueada(minutos)
            raise

        if usuario:
            limpar_bloqueio(usuario)
        registrar(
            request,
            RegistroAuditoria.Acao.LOGIN,
            RegistroAuditoria.Tipo.SESSAO,
            f"entrou no sistema ({email})",
            objeto_id=usuario.pk if usuario else None,
            usuario=usuario,
        )
        return resposta
