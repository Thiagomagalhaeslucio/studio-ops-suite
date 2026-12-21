from django.conf import settings
from django.db import models

from clientes.models import Cliente


class Tarefa(models.Model):
    """Tarefa que o Admin atribui a um funcionário; o responsável (ou o Admin) marca como feita."""

    titulo = models.CharField(max_length=200)
    descricao = models.TextField(blank=True)
    responsavel = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="tarefas")
    criado_por = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="tarefas_criadas"
    )
    cliente = models.ForeignKey(Cliente, on_delete=models.SET_NULL, null=True, blank=True, related_name="tarefas")
    prazo = models.DateField(null=True, blank=True)
    concluida = models.BooleanField(default=False)
    concluida_em = models.DateTimeField(null=True, blank=True)
    criada_em = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["concluida", "prazo", "-criada_em"]

    def __str__(self):
        return self.titulo


class Notificacao(models.Model):
    class Tipo(models.TextChoices):
        TAREFA = "tarefa", "Tarefa"
        CAPTACAO_APROVADA = "captacao_aprovada", "Captação aprovada"
        CONTEUDO_ATRASADO = "conteudo_atrasado", "Conteúdo atrasado"
        CLIENTE_EXCLUIDO = "cliente_excluido", "Cliente excluído"
        CONTRATO = "contrato", "Contrato"
        AVISO = "aviso", "Aviso"

    usuario = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="notificacoes")
    tipo = models.CharField(max_length=30, choices=Tipo.choices, default=Tipo.AVISO)
    texto = models.CharField(max_length=500)
    link = models.CharField(max_length=200, blank=True)
    lida = models.BooleanField(default=False)
    lida_em = models.DateTimeField(null=True, blank=True)
    criada_em = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-criada_em", "-id"]

    def __str__(self):
        return f"{self.usuario}: {self.texto}"
