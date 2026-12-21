from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand

from notificacoes.models import Notificacao
from notificacoes.servicos import LINK_ATRASOS, contar_conteudos_atrasados, texto_atrasos


class Command(BaseCommand):
    help = (
        "Cria o resumo diário de conteúdos atrasados (data de publicação passou e não está Aprovado nem Programado) "
        "para cada Admin: no máximo um aviso por Admin, que substitui o resumo anterior ainda não lido. "
        "Sem atrasados, apaga os avisos de atraso que sobraram. Rodar 1x por dia."
    )

    def handle(self, *args, **options):
        tipo = Notificacao.Tipo.CONTEUDO_ATRASADO
        atrasados = contar_conteudos_atrasados()
        if not atrasados:
            Notificacao.objects.filter(tipo=tipo).delete()
            self.stdout.write("Nenhum conteúdo atrasado.")
            return

        texto = texto_atrasos(atrasados)
        for admin in get_user_model().objects.filter(papel="admin", is_active=True):
            Notificacao.objects.filter(usuario=admin, tipo=tipo, lida=False).delete()
            Notificacao.objects.create(usuario=admin, tipo=tipo, texto=texto, link=LINK_ATRASOS)
        self.stdout.write(f"Resumo enviado aos Admins: {texto}.")
