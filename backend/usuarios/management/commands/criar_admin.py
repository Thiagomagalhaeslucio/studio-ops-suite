import getpass

from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.core.management.base import BaseCommand, CommandError

from usuarios.models import Usuario


class Command(BaseCommand):
    help = "Cria (ou promove) uma conta de Admin. A senha é pedida no terminal e nunca fica em arquivo."

    def add_arguments(self, parser):
        parser.add_argument("--email", required=True)
        parser.add_argument("--nome", default="")
        parser.add_argument("--sobrenome", default="")
        parser.add_argument(
            "--temporaria", action="store_true",
            help="Senha provisória: no primeiro acesso a pessoa é obrigada a escolher a própria senha.",
        )

    def handle(self, *args, **opcoes):
        email = Usuario.objects.normalize_email(opcoes["email"])
        senha = getpass.getpass("Senha: ")
        if senha != getpass.getpass("Repita a senha: "):
            raise CommandError("As senhas não são iguais.")
        try:
            validate_password(senha)
        except ValidationError as erro:
            raise CommandError(" ".join(erro.messages))

        usuario = Usuario.objects.filter(email__iexact=email).first() or Usuario(email=email, username=email[:150])
        usuario.first_name = opcoes["nome"] or usuario.first_name
        usuario.last_name = opcoes["sobrenome"] or usuario.last_name
        usuario.papel = Usuario.Papel.ADMIN
        usuario.is_active = True
        usuario.deve_trocar_senha = opcoes["temporaria"]
        usuario.set_password(senha)
        usuario.save()
        self.stdout.write(self.style.SUCCESS(f"Admin pronto: {email}"))
