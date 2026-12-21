from datetime import timedelta

from django.core.management.base import BaseCommand
from django.utils import timezone

from notificacoes.models import Notificacao


class Command(BaseCommand):
    help = (
        "Apaga notificações lidas há mais de N dias (padrão: 14) e as não lidas criadas há mais de "
        "M dias (padrão: 30). Rodar 1x por dia."
    )

    def add_arguments(self, parser):
        parser.add_argument("--dias", type=int, default=14, help="prazo das lidas, contado da leitura")
        parser.add_argument("--dias-nao-lidas", type=int, default=30, help="prazo das não lidas, contado da criação")

    def handle(self, *args, **options):
        agora = timezone.now()
        lidas, _ = Notificacao.objects.filter(
            lida=True, lida_em__lt=agora - timedelta(days=options["dias"])
        ).delete()
        nao_lidas, _ = Notificacao.objects.filter(
            lida=False, criada_em__lt=agora - timedelta(days=options["dias_nao_lidas"])
        ).delete()
        self.stdout.write(f"{lidas} lida(s) e {nao_lidas} não lida(s) apagada(s).")
