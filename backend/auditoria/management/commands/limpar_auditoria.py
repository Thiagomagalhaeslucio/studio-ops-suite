from datetime import timedelta

from django.core.management.base import BaseCommand
from django.utils import timezone

from auditoria.models import RegistroAuditoria


class Command(BaseCommand):
    help = "Apaga registros de auditoria mais antigos que N dias (padrão: 60). Rodar 1x por dia."

    def add_arguments(self, parser):
        parser.add_argument("--dias", type=int, default=60)

    def handle(self, *args, **options):
        limite = timezone.now() - timedelta(days=options["dias"])
        apagados, _ = RegistroAuditoria.objects.filter(criado_em__lt=limite).delete()
        self.stdout.write(f"{apagados} registro(s) de auditoria apagado(s).")
