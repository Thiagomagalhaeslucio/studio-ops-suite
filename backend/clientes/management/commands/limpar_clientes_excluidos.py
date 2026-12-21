from datetime import timedelta

from django.core.management.base import BaseCommand
from django.utils import timezone

from clientes.models import Cliente


class Command(BaseCommand):
    help = (
        "Apaga de vez os clientes excluídos há mais de N dias (padrão: 60), "
        "com conteúdos e captações (CASCADE). Rodar 1x por dia."
    )

    def add_arguments(self, parser):
        parser.add_argument("--dias", type=int, default=60)

    def handle(self, *args, **options):
        limite = timezone.now() - timedelta(days=options["dias"])
        apagados, _ = Cliente.objects.filter(excluido_em__lt=limite).delete()
        self.stdout.write(f"{apagados} registro(s) apagado(s) (clientes excluídos há mais de {options['dias']} dias e o que dependia deles).")
