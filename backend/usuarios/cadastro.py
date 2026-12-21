import secrets

from django.conf import settings
from django.core.mail import send_mail

# Sem 0/O, 1/l/I: a senha temporária é lida no e-mail e digitada à mão.
ALFABETO_SENHA = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789"


def gerar_senha_temporaria(tamanho=12):
    return "".join(secrets.choice(ALFABETO_SENHA) for _ in range(tamanho))


def enviar_acesso(usuario, senha_temporaria):
    """Manda ao funcionário o e-mail de acesso e a senha temporária (ela só existe neste e-mail)."""
    send_mail(
        "Lumen Studio — seu acesso ao sistema",
        (
            f"Olá, {usuario.get_full_name() or usuario.username}.\n\n"
            "Sua conta no sistema da Lumen Studio foi criada.\n\n"
            f"Endereço: {settings.FRONTEND_URL}\n"
            f"E-mail de acesso: {usuario.email}\n"
            f"Senha temporária: {senha_temporaria}\n\n"
            "No primeiro acesso o sistema vai pedir para você escolher a sua senha definitiva. "
            "Ninguém da empresa tem acesso a ela."
        ),
        settings.DEFAULT_FROM_EMAIL,
        [usuario.email],
        fail_silently=False,
    )
