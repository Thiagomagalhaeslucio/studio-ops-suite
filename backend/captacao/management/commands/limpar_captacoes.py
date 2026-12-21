from datetime import timedelta

from django.core.management.base import BaseCommand
from django.utils import timezone

from captacao.models import CaptacaoSessao


class Command(BaseCommand):
    help = (
        "Apaga captações aprovadas há mais de N dias (padrão: 365). "
        "Os conteúdos criados a partir delas não são apagados. Rodar 1x por dia."
    )

    def add_arguments(self, parser):
        parser.add_argument("--dias", type=int, default=365, help="contado da aprovação")

    def handle(self, *args, **options):
        limite = timezone.now() - timedelta(days=options["dias"])
        apagadas, _ = CaptacaoSessao.objects.filter(
            status=CaptacaoSessao.Status.APROVADA, aprovado_em__lt=limite
        ).delete()
        self.stdout.write(f"{apagadas} captação(ões) aprovada(s) apagada(s).")
