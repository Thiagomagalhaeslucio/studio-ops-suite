from datetime import timedelta

from django.core.management.base import BaseCommand
from django.utils import timezone

from fila_edicao.models import ConteudoEdicao, FilaEdicaoTag


class Command(BaseCommand):
    help = (
        "Tira da Fila de Edições os itens que estão em 'Pronto!' há mais de N dias (padrão: 60). "
        "Só o registro da fila é apagado: o conteúdo continua em Conteúdos e no calendário. Rodar 1x por dia."
    )

    def add_arguments(self, parser):
        parser.add_argument("--dias", type=int, default=60)

    def handle(self, *args, **options):
        limite = timezone.now() - timedelta(days=options["dias"])
        apagados, _ = ConteudoEdicao.objects.filter(
            tag_edicao__nome=FilaEdicaoTag.NOME_FINAL, pronto_em__lt=limite
        ).delete()
        self.stdout.write(f"{apagados} item(ns) pronto(s) saíram da fila.")
