from django.conf import settings
from django.core.validators import MaxValueValidator
from django.db import models

from clientes.models import Cliente
from conteudos.models import Conteudo


class CaptacaoSessao(models.Model):
    """
    Uma sessão de captação em campo (digitaliza o checklist físico).
    Aparece tanto na lista geral "Captações" quanto na sub-aba do cliente.

    Fluxo: salvar -> aguardando aprovação -> ADM aprova -> cada item vira
    um Conteudo do cliente e entra na Fila de Edições (ver views.aprovar).
    """

    class Status(models.TextChoices):
        RASCUNHO = "rascunho", "Rascunho"
        AGUARDANDO_APROVACAO = "aguardando_aprovacao", "Aguardando aprovação"
        APROVADA = "aprovada", "Aprovada"

    cliente = models.ForeignKey(Cliente, on_delete=models.CASCADE, related_name="captacoes")
    responsavel = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name="captacoes_responsavel"
    )
    titulo = models.CharField(max_length=120, blank=True, default="")
    data_captacao = models.DateField()
    observacoes = models.TextField(blank=True)
    # Tempo de gravação medido pelo cronômetro do "Iniciar captação", em segundos. Vazio = não cronometrada.
    duracao_segundos = models.PositiveIntegerField(
        null=True, blank=True, validators=[MaxValueValidator(24 * 60 * 60)]
    )
    status = models.CharField(max_length=30, choices=Status.choices, default=Status.AGUARDANDO_APROVACAO)
    aprovado_por = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="captacoes_aprovadas"
    )
    aprovado_em = models.DateTimeField(null=True, blank=True)
    criado_em = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-data_captacao"]

    def __str__(self):
        return f"{self.cliente.nome} — {self.data_captacao}"

    @property
    def quantidade_conteudos(self):
        """Contador automático, baseado no nº de itens/temas cadastrados."""
        return self.itens.count()


class CaptacaoItem(models.Model):

    class Formato(models.TextChoices):
        VIDEO = "video", "Vídeo"
        FOTO = "foto", "Foto"

    sessao = models.ForeignKey(CaptacaoSessao, on_delete=models.CASCADE, related_name="itens")
    tema_video = models.CharField(max_length=200)
    # Foto vira Conteudo na aprovação, mas não entra na Fila de Edições (só vídeo é editado).
    # db_default deixa o código antigo (que não manda o campo) continuar gravando durante o deploy.
    formato = models.CharField(
        max_length=10, choices=Formato.choices, default=Formato.VIDEO, db_default=Formato.VIDEO
    )
    ordem = models.PositiveSmallIntegerField(default=0)
    # Preenchido na aprovação: o Conteudo criado a partir deste tema.
    conteudo = models.ForeignKey(
        Conteudo, on_delete=models.SET_NULL, null=True, blank=True, related_name="itens_captacao"
    )

    class Meta:
        ordering = ["ordem"]

    def __str__(self):
        return self.tema_video


class CaptacaoCriterio(models.Model):
    """Critério editável do checklist de captação."""

    nome = models.CharField(max_length=60)
    ordem = models.PositiveSmallIntegerField(default=0)
    ativo = models.BooleanField(default=True)

    class Meta:
        ordering = ["ordem", "id"]

    def __str__(self):
        return self.nome


class CaptacaoItemCheck(models.Model):

    class Estado(models.TextChoices):
        CONCLUIDO = "concluido", "Concluído (✓)"
        NAO_APLICAVEL = "nao_aplicavel", "Não aplicável (—)"
        PENDENTE = "pendente", "Pendente (vazio)"

    item = models.ForeignKey(CaptacaoItem, on_delete=models.CASCADE, related_name="checks")
    criterio = models.ForeignKey(CaptacaoCriterio, on_delete=models.PROTECT, related_name="checks")
    estado = models.CharField(max_length=20, choices=Estado.choices, default=Estado.PENDENTE)
    # Nome do critério na hora em que o check foi criado: renomear o critério depois não muda o histórico.
    criterio_nome = models.CharField(max_length=60, blank=True)

    class Meta:
        unique_together = ("item", "criterio")

    def save(self, *args, **kwargs):
        if not self.criterio_nome:
            self.criterio_nome = self.criterio.nome
        super().save(*args, **kwargs)
