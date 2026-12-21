from django.db.models.signals import post_delete, post_save
from django.dispatch import receiver

from conteudos.models import Conteudo

from .servicos import atualizar_avisos_de_atraso


@receiver([post_save, post_delete], sender=Conteudo)
def conteudo_mudou(sender, **kwargs):
    """Mudou status/data ou apagou um conteúdo: o aviso de atraso dos Admins não pode ficar com número velho."""
    atualizar_avisos_de_atraso()
