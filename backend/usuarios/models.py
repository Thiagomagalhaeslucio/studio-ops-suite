from datetime import timedelta

from django.contrib.auth.models import AbstractUser
from django.db import models
from django.utils import timezone

MINUTOS_ONLINE = 5


class Usuario(AbstractUser):
    """
    Usuário do sistema. Cada funcionário tem login individual e exclusivo
    (sem contas compartilhadas — decisão travada no documento de requisitos).
    """

    class Papel(models.TextChoices):
        ADMIN = "admin", "Admin"
        FUNCIONARIO = "funcionario", "Funcionário"

    papel = models.CharField(max_length=20, choices=Papel.choices, default=Papel.FUNCIONARIO)
    # username herdado do AbstractUser fica disponível, mas login é feito por e-mail
    email = models.EmailField(unique=True)
    # Conta criada pelo Admin com senha temporária: no primeiro acesso o funcionário escolhe a definitiva.
    deve_trocar_senha = models.BooleanField(default=False)
    # Presença: atualizado nas requisições da pessoa (no máximo 1x por minuto). "Online" = visto há pouco.
    ultimo_acesso = models.DateTimeField(null=True, blank=True)
    # Bloqueio por senha errada (ver usuarios/bloqueio.py): contagem de erros seguidos, fim do bloqueio atual
    # e quantos bloqueios seguidos já houve (o tempo dobra a cada um, até 1 hora).
    falhas_login = models.PositiveSmallIntegerField(default=0)
    bloqueios_seguidos = models.PositiveSmallIntegerField(default=0)
    bloqueado_ate = models.DateTimeField(null=True, blank=True)

    USERNAME_FIELD = "email"
    REQUIRED_FIELDS = ["username"]

    def __str__(self):
        return f"{self.get_full_name() or self.username} ({self.papel})"

    @property
    def is_admin(self):
        return self.papel == self.Papel.ADMIN

    @property
    def bloqueado(self):
        return bool(self.bloqueado_ate and self.bloqueado_ate > timezone.now())

    @property
    def online(self):
        return bool(self.ultimo_acesso and timezone.now() - self.ultimo_acesso <= timedelta(minutes=MINUTOS_ONLINE))
