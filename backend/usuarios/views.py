import logging

from django.db import transaction
from rest_framework import permissions, status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from auditoria.models import RegistroAuditoria
from auditoria.registro import registrar

from .bloqueio import limpar_bloqueio
from .cadastro import enviar_acesso, gerar_senha_temporaria
from .models import Usuario
from .seguranca import revogar_sessoes
from rest_framework.throttling import SimpleRateThrottle

from .permissions import AdminOuProprio, IsAdmin
from .serializers import AlterarEmailSerializer, PerfilSerializer, TrocarSenhaSerializer, UsuarioCreateSerializer, UsuarioSerializer

logger = logging.getLogger(__name__)


class LimiteTrocaEmail(SimpleRateThrottle):
    """Limita as tentativas de trocar o e-mail (a senha atual é pedida, então não pode ser testada à vontade)."""

    scope = "email"

    def get_cache_key(self, request, view):
        return self.cache_format % {"scope": self.scope, "ident": request.user.pk}


class UsuarioViewSet(viewsets.ModelViewSet):
    """
    Equipe. Só o Admin cadastra, edita os outros, desativa/restaura e desbloqueia; cada pessoa só edita
    o próprio nome. DELETE não apaga a conta: desativa (conteúdos, tarefas e auditoria continuam apontando
    para ela) e `restaurar` desfaz.
    """

    queryset = Usuario.objects.all().order_by("first_name")

    def get_serializer_class(self):
        if self.action == "create":
            return UsuarioCreateSerializer
        if self.action in ("update", "partial_update") and not self.request.user.is_admin:
            return PerfilSerializer
        return UsuarioSerializer

    def get_permissions(self):
        if self.action in ("create", "destroy", "restaurar", "desbloquear", "alterar_email"):
            return [IsAdmin()]
        if self.action in ("update", "partial_update"):
            return [permissions.IsAuthenticated(), AdminOuProprio()]
        return [permissions.IsAuthenticated()]

    def perform_update(self, serializer):
        antes = {c: getattr(serializer.instance, c) for c in serializer.validated_data}
        usuario = serializer.save()
        depois = {c: getattr(usuario, c) for c in antes}
        if antes != depois:
            registrar(
                self.request, RegistroAuditoria.Acao.ALTEROU, RegistroAuditoria.Tipo.USUARIO,
                f"alterou a conta de {usuario.email}", objeto_id=usuario.pk, detalhes={"antes": antes, "depois": depois},
            )

    def destroy(self, request, *args, **kwargs):
        """DELETE /api/usuarios/{id}/: desativa a conta (não apaga). Perde o login na hora; `restaurar` desfaz."""
        usuario = self.get_object()
        if usuario.pk == request.user.pk:
            return Response({"detail": "Você não pode desativar a sua própria conta."}, status=status.HTTP_400_BAD_REQUEST)
        usuario.is_active = False
        usuario.save(update_fields=["is_active"])
        revogar_sessoes(usuario)
        registrar(
            request, RegistroAuditoria.Acao.APAGOU, RegistroAuditoria.Tipo.USUARIO,
            f"desativou a conta de {usuario.email}", objeto_id=usuario.pk,
        )
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=True, methods=["post"])
    def restaurar(self, request, pk=None):
        """POST /api/usuarios/{id}/restaurar/: reativa uma conta desativada."""
        usuario = self.get_object()
        usuario.is_active = True
        usuario.save(update_fields=["is_active"])
        registrar(
            request, RegistroAuditoria.Acao.RESTAUROU, RegistroAuditoria.Tipo.USUARIO,
            f"restaurou a conta de {usuario.email}", objeto_id=usuario.pk,
        )
        return Response(UsuarioSerializer(usuario, context=self.get_serializer_context()).data)

    @action(detail=True, methods=["post"])
    def desbloquear(self, request, pk=None):
        """POST /api/usuarios/{id}/desbloquear/: tira o bloqueio por senha errada na hora."""
        usuario = self.get_object()
        limpar_bloqueio(usuario)
        usuario.refresh_from_db()
        registrar(
            request, RegistroAuditoria.Acao.DESBLOQUEOU, RegistroAuditoria.Tipo.USUARIO,
            f"desbloqueou a conta de {usuario.email}", objeto_id=usuario.pk,
        )
        return Response(UsuarioSerializer(usuario, context=self.get_serializer_context()).data)

    def create(self, request, *args, **kwargs):
        """
        POST /api/usuarios/ {first_name, last_name, email, papel?}: cria a conta com senha
        temporária gerada aqui e manda por e-mail. A senha não volta na resposta, então o
        Admin nunca a vê. Se o e-mail não puder ser enviado, a conta não é criada.
        """
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        senha = gerar_senha_temporaria()
        try:
            with transaction.atomic():
                dados = serializer.validated_data
                usuario = Usuario(**dados, username=dados["email"][:150], deve_trocar_senha=True)
                usuario.set_password(senha)
                usuario.save()
                enviar_acesso(usuario, senha)
        except Exception:
            logger.exception("Falha ao cadastrar %s (e-mail com a senha temporária)", dados["email"])
            return Response(
                {"detail": "Não foi possível enviar o e-mail com a senha temporária. A conta não foi criada."},
                status=status.HTTP_502_BAD_GATEWAY,
            )
        registrar(
            request, RegistroAuditoria.Acao.CRIOU, RegistroAuditoria.Tipo.USUARIO,
            f"cadastrou a conta de {usuario.email}", objeto_id=usuario.pk,
        )
        return Response(UsuarioSerializer(usuario, context=self.get_serializer_context()).data, status=status.HTTP_201_CREATED)

    @action(detail=False, methods=["post"], url_path="trocar-senha")
    def trocar_senha(self, request):
        """POST /api/usuarios/trocar-senha/ {senha_atual, nova_senha}: usado no popup do primeiro acesso."""
        serializer = TrocarSenhaSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        usuario = request.user
        usuario.set_password(serializer.validated_data["nova_senha"])
        usuario.deve_trocar_senha = False
        usuario.save(update_fields=["password", "deve_trocar_senha"])
        return Response({"detail": "Senha alterada."})

    @action(
        detail=False, methods=["post"], url_path="alterar-email",
        permission_classes=[permissions.IsAuthenticated, IsAdmin],
        throttle_classes=[LimiteTrocaEmail],
    )
    def alterar_email(self, request):
        """POST /api/usuarios/alterar-email/ {senha_atual, novo_email}: o Admin troca o próprio e-mail de login."""
        serializer = AlterarEmailSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        usuario = request.user
        anterior = usuario.email
        usuario.email = serializer.validated_data["novo_email"]
        usuario.username = usuario.email[:150]
        usuario.save(update_fields=["email", "username"])
        logger.info("E-mail de login alterado (usuario %s)", usuario.pk)
        return Response(UsuarioSerializer(usuario, context={"request": request}).data)

    @action(detail=False, methods=["get"])
    def me(self, request):
        """GET /api/usuarios/me/ — usado pelo AuthContext do front pra saber quem está logado."""
        serializer = UsuarioSerializer(request.user, context={"request": request})
        return Response(serializer.data)
