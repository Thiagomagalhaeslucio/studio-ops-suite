from django.conf import settings
from django.db import models
from django.utils import timezone

from conteudos.models import Conteudo


class FilaEdicaoTag(models.Model):
    """
    Tags do fluxo interno de pós-produção — DISTINTAS das tags de produção
    (Gravado/Editado/Publicado/Atrasado) e do status de aprovação do cliente.

    ⏳ Pendente de decisão (doc de requisitos): conjunto fixo ou configurável
    pela dona da empresa. Modelado aqui como tabela (configurável) já que é
    mais barato restringir depois do que migrar de enum pra tabela.
    Tags atuais: as 5 da reunião (ver TAGS_PADRAO). Pendente com a dona:
    "Editado" e "Atrasado" também existem nas tags de produção do Conteudo.
    """

    # As 5 tags definidas na reunião (migration 0003). A de menor `ordem` é a
    # de entrada na fila (captação aprovada = vídeo já gravado).
    TAGS_PADRAO = [
        {"nome": "Gravado mas não editado...", "ordem": 1},
        {"nome": "Editado", "ordem": 2},
        {"nome": "Pronto!", "ordem": 3},
        {"nome": "Atrasado", "ordem": 4},
        {"nome": "Não foi gravado.", "ordem": 5},
    ]

    # Etapa final do fluxo: o item já está pronto e sai da fila ativa.
    NOME_FINAL = "Pronto!"

    nome = models.CharField(max_length=50, unique=True)
    ordem = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ["ordem"]

    def __str__(self):
        return self.nome

    @classmethod
    def garantir_padrao(cls):
        """Cria as tags padrão se a tabela estiver vazia (primeiro uso do sistema)."""
        if not cls.objects.exists():
            for item in cls.TAGS_PADRAO:
                cls.objects.create(**item)

    @classmethod
    def primeira(cls):
        """Tag de entrada na fila (menor `ordem`)."""
        cls.garantir_padrao()
        return cls.objects.order_by("ordem").first()


class ConteudoEdicao(models.Model):
    class Prioridade(models.TextChoices):
        BAIXA = "baixa", "Baixa"
        MEDIA = "media", "Média"
        ALTA = "alta", "Alta"
        URGENTE = "urgente", "Urgente"

    conteudo = models.OneToOneField(Conteudo, on_delete=models.CASCADE, related_name="edicao")
    tag_edicao = models.ForeignKey(FilaEdicaoTag, on_delete=models.PROTECT, related_name="itens")
    editor_responsavel = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="itens_edicao"
    )
    prioridade = models.CharField(max_length=10, choices=Prioridade.choices, default=Prioridade.MEDIA)
    prazo = models.DateField(null=True, blank=True)
    observacoes = models.TextField(blank=True)  # anotação do admin na Fila
    link = models.URLField(max_length=500, blank=True)  # link do material (ex.: pasta/arquivo no Drive), clicável na Fila
    aviso = models.BooleanField(default=False)  # destaque "⚠ AVISO" na Fila
    atualizado_em = models.DateTimeField(auto_now=True)
    # Quando o item entrou em "Pronto!" (a limpeza automática conta os dias a partir daqui).
    pronto_em = models.DateTimeField(null=True, blank=True)

    def __str__(self):
        return f"{self.conteudo} — {self.tag_edicao}"

    def save(self, *args, **kwargs):
        # Mantém `pronto_em` coerente com a etapa: marca ao entrar em "Pronto!", limpa ao sair.
        if self.tag_edicao.nome == FilaEdicaoTag.NOME_FINAL:
            if self.pronto_em is None:
                self.pronto_em = timezone.now()
        else:
            self.pronto_em = None
        campos = kwargs.get("update_fields")
        if campos is not None:
            kwargs["update_fields"] = {*campos, "pronto_em"}
        super().save(*args, **kwargs)
