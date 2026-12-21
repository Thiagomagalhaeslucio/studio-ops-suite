from datetime import timedelta

from django.db import transaction
from django.utils import timezone

from auditoria.models import RegistroAuditoria
from auditoria.registro import registrar

from .models import Usuario

MAX_FALHAS = 5
MINUTOS_PRIMEIRO_BLOQUEIO = 15
MINUTOS_MAXIMO_BLOQUEIO = 60


def minutos_restantes(usuario):
    """Minutos (arredondados para cima) até o bloqueio acabar; 0 se a conta não está bloqueada."""
    if not usuario.bloqueado:
        return 0
    return max(1, -(-int((usuario.bloqueado_ate - timezone.now()).total_seconds()) // 60))


def registrar_falha(request, usuario):
    """
    Conta um erro de senha. No 5º erro seguido a conta fica bloqueada por 15 min; se errar 5 de novo
    depois de liberada, o tempo dobra (30, 60), sem passar de 1 hora. Libera sozinha: não depende do Admin.
    Devolve os minutos de bloqueio se este erro bloqueou a conta, ou 0.
    """
    with transaction.atomic():
        usuario = Usuario.objects.select_for_update().get(pk=usuario.pk)
        usuario.falhas_login += 1
        bloqueou = usuario.falhas_login >= MAX_FALHAS
        if bloqueou:
            usuario.bloqueios_seguidos += 1
            minutos = min(MINUTOS_PRIMEIRO_BLOQUEIO * 2 ** (usuario.bloqueios_seguidos - 1), MINUTOS_MAXIMO_BLOQUEIO)
            usuario.bloqueado_ate = timezone.now() + timedelta(minutes=minutos)
            usuario.falhas_login = 0
        usuario.save(update_fields=["falhas_login", "bloqueios_seguidos", "bloqueado_ate"])
    if not bloqueou:
        return 0
    registrar(
        request,
        RegistroAuditoria.Acao.BLOQUEOU,
        RegistroAuditoria.Tipo.USUARIO,
        f"a conta de {usuario.email} foi bloqueada por {minutos} min após {MAX_FALHAS} erros de senha",
        objeto_id=usuario.pk,
        usuario=usuario,
    )
    return minutos


def limpar_bloqueio(usuario):
    """Entrou com sucesso, trocou a senha por e-mail ou o Admin desbloqueou: zera tudo."""
    Usuario.objects.filter(pk=usuario.pk).update(falhas_login=0, bloqueios_seguidos=0, bloqueado_ate=None)
