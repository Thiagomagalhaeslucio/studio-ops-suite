from django.conf import settings
from django.db import models


class RegistroAuditoria(models.Model):
    """Quem fez o quê. Só o servidor grava; a API apenas lista (só Admin)."""

    class Acao(models.TextChoices):
        CRIOU = "criou", "Criou"
        APAGOU = "apagou", "Apagou"
        EXCLUIU = "excluiu", "Excluiu"  # exclusão suave de cliente
        RESTAUROU = "restaurou", "Restaurou"
        ALTEROU = "alterou", "Alterou"  # só contrato
        APROVOU = "aprovou", "Aprovou"  # captação
        LOGIN = "login", "Login"
        LOGIN_FALHOU = "login_falhou", "Login falhou"
        BLOQUEOU = "bloqueou", "Bloqueou"  # conta bloqueada por senha errada
        DESBLOQUEOU = "desbloqueou", "Desbloqueou"

    class Tipo(models.TextChoices):
        CLIENTE = "cliente", "Cliente"
        CONTEUDO = "conteudo", "Conteúdo"
        CAPTACAO = "captacao", "Captação"
        ITEM_FILA = "item_fila", "Item da Fila de Edições"
        CRITERIO = "criterio", "Critério"
        INFO_IMPORTANTE = "info_importante", "Informação importante"
        CONTRATO = "contrato", "Contrato"
        SESSAO = "sessao", "Sessão (login)"
        USUARIO = "usuario", "Usuário"
        TAREFA = "tarefa", "Tarefa"

    usuario = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="registros_auditoria"
    )
    acao = models.CharField(max_length=20, choices=Acao.choices)
    tipo = models.CharField(max_length=20, choices=Tipo.choices)
    objeto_id = models.PositiveIntegerField(null=True, blank=True)
    # Frase pronta; guarda os nomes porque o objeto pode não existir mais.
    descricao = models.CharField(max_length=500)
    detalhes = models.JSONField(null=True, blank=True)
    ip = models.GenericIPAddressField(null=True, blank=True)
    criado_em = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-criado_em", "-id"]

    def __str__(self):
        return f"{self.acao} {self.tipo}: {self.descricao}"
