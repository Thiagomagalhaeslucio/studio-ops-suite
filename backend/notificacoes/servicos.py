from django.contrib.auth import get_user_model

from .models import Notificacao


def nome_do_usuario(usuario):
    return usuario.get_full_name() or usuario.username


def notificar(usuario, tipo, texto, link=""):
    return Notificacao.objects.create(usuario=usuario, tipo=tipo, texto=texto[:500], link=link)


def notificar_admins(tipo, texto, link="", exceto=None):
    """Uma notificação para cada Admin ativo (menos `exceto`, normalmente quem fez a ação)."""
    admins = get_user_model().objects.filter(papel="admin", is_active=True)
    if exceto is not None:
        admins = admins.exclude(pk=exceto.pk)
    Notificacao.objects.bulk_create(
        [Notificacao(usuario=admin, tipo=tipo, texto=texto[:500], link=link) for admin in admins]
    )


# Aviso de conteúdos atrasados: um resumo por Admin, que abre o painel de Agendamentos (lá aparece a lista dos atrasados).
LINK_ATRASOS = "/conteudos?view=agendamentos"


def contar_conteudos_atrasados():
    """Atrasado = a data de publicação passou e o conteúdo não está Aprovado nem Programado."""
    from django.utils import timezone

    from conteudos.models import Conteudo

    return (
        Conteudo.objects.filter(data_publicacao__lt=timezone.localdate(), cliente__excluido_em__isnull=True)
        .exclude(status__in=[Conteudo.Status.APROVADO, Conteudo.Status.PROGRAMADO])
        .count()
    )


def texto_atrasos(quantidade):
    return f"{quantidade} conteúdo atrasado" if quantidade == 1 else f"{quantidade} conteúdos atrasados"


def atualizar_avisos_de_atraso():
    """
    Mantém em dia os avisos de atraso que já existem (lidos ou não): corrige a contagem ou
    apaga quando não sobra nenhum atrasado. Não cria aviso novo; isso é da rotina diária.
    """
    avisos = Notificacao.objects.filter(tipo=Notificacao.Tipo.CONTEUDO_ATRASADO)
    if not avisos.exists():
        return
    quantidade = contar_conteudos_atrasados()
    if quantidade:
        avisos.update(texto=texto_atrasos(quantidade), link=LINK_ATRASOS)
    else:
        avisos.delete()
