from django.conf import settings
from django.db import models

from clientes.models import Cliente


class Conteudo(models.Model):
    class Status(models.TextChoices):
        RASCUNHO = "rascunho", "Rascunho"
        EM_APROVACAO = "em_aprovacao", "Em Aprovação"
        AJUSTE = "ajuste", "Ajuste"
        APROVADO = "aprovado", "Aprovado"
        PROGRAMADO = "programado", "Programado"

    class Turno(models.TextChoices):
        ALMOCO = "almoco", "Almoço"
        JANTA = "janta", "Janta"

    # ⏳ pendente no doc de requisitos: confirmar quais formatos ficam
    class Formato(models.TextChoices):
        ESTATICO = "estatico", "Estático"
        CARROSSEL = "carrossel", "Carrossel"
        REELS = "reels", "Reels"
        STORY = "story", "Story"

    cliente = models.ForeignKey(Cliente, on_delete=models.CASCADE, related_name="conteudos")
    tema = models.CharField(max_length=200)
    tipo = models.CharField(max_length=100, blank=True)
    formato = models.CharField(max_length=20, choices=Formato.choices, blank=True)
    veiculacao = models.CharField(max_length=100, blank=True)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.RASCUNHO)
    data_publicacao = models.DateField(null=True, blank=True)
    hora_publicacao = models.TimeField(null=True, blank=True)
    turno = models.CharField(max_length=10, choices=Turno.choices, null=True, blank=True)
    responsavel = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name="conteudos_responsavel"
    )
    modo_aprovacao = models.CharField(max_length=100, blank=True)
    # Marcação "⚠ AVISO" (ex.: "Loja não abre" toda segunda) — destaque amarelo pra toda a equipe.
    aviso = models.BooleanField(default=False)
    # Datas do ciclo de produção — base do "tempo médio de entrega" no Dashboard e no Relatório.
    data_inicio = models.DateField(null=True, blank=True)
    data_entrega = models.DateField(null=True, blank=True)
    criado_em = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["data_publicacao", "hora_publicacao"]
        indexes = [
            models.Index(fields=["data_publicacao"]),
            models.Index(fields=["status"]),
            models.Index(fields=["cliente", "data_publicacao"]),
        ]

    def __str__(self):
        return f"{self.cliente.nome} — {self.tema}"


class ConteudoMidia(models.Model):
    conteudo = models.ForeignKey(Conteudo, on_delete=models.CASCADE, related_name="midias")
    arquivo = models.FileField(upload_to="conteudos/midias/")
    tipo = models.CharField(max_length=30, blank=True)


class ConteudoLegenda(models.Model):
    conteudo = models.OneToOneField(Conteudo, on_delete=models.CASCADE, related_name="legenda")
    texto = models.TextField(blank=True)
    status = models.CharField(max_length=30, blank=True)
