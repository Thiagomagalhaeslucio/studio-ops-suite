from django.conf import settings
from django.core.validators import RegexValidator
from django.db import models


class Cliente(models.Model):
    class Status(models.TextChoices):
        ATIVO = "ativo", "Ativo"
        INATIVO = "inativo", "Inativo"

    nome = models.CharField(max_length=200)
    apelido = models.CharField("@ da rede social", max_length=100, blank=True)
    segmento = models.CharField(max_length=100, blank=True)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.ATIVO)
    # WhatsApp virou tabela separada (ClienteWhatsapp) pra suportar múltiplos números —
    # ver classe abaixo. Campo antigo removido daqui.
    email = models.EmailField(blank=True)
    cpf_cnpj = models.CharField(max_length=20, blank=True)
    estado = models.CharField(max_length=2, blank=True)
    cidade = models.CharField(max_length=100, blank=True)
    origem = models.CharField(max_length=100, blank=True)  # texto livre — front oferece "Parceria" como opção
    fuso_horario = models.CharField(max_length=50, default="America/Sao_Paulo")
    # modo_aprovacao_padrao removido do formulário (feedback da dona da empresa)
    programacao_automatica_beta = models.BooleanField(default=False)
    # Cor do avatar do cliente (#RRGGBB). Vazio = automática (o front calcula a partir do id).
    cor = models.CharField(
        max_length=7,
        blank=True,
        default="",
        validators=[RegexValidator(r"^#[0-9A-Fa-f]{6}$", "Use uma cor no formato #RRGGBB.")],
    )
    criado_por = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name="clientes_criados"
    )
    criado_em = models.DateTimeField(auto_now_add=True)
    # Exclusão suave: preenchido = cliente na lixeira (some das listagens e é apagado de vez após 60 dias).
    excluido_em = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["nome"]

    def __str__(self):
        return self.nome


class ClienteWhatsapp(models.Model):
    """Vários números por cliente (ex: comercial, responsável) — pedido no feedback da aba Básico.
    Nenhum número é obrigatório: a lista pode ficar vazia."""

    cliente = models.ForeignKey(Cliente, on_delete=models.CASCADE, related_name="whatsapps")
    numero = models.CharField(max_length=30)
    rotulo = models.CharField(max_length=50, blank=True, help_text="Ex: Comercial, Responsável")
    principal = models.BooleanField(default=False)

    def __str__(self):
        return self.numero


class ClienteRede(models.Model):
    class Rede(models.TextChoices):
        INSTAGRAM = "instagram", "Instagram"
        GOOGLE_MEU_NEGOCIO = "google_meu_negocio", "Google Meu Negócio"
        IFOOD = "ifood", "iFood"
        CARDAPIO_DIGITAL = "cardapio_digital", "Cardápio Digital"

    cliente = models.ForeignKey(Cliente, on_delete=models.CASCADE, related_name="redes")
    rede = models.CharField(max_length=30, choices=Rede.choices)
    # Sem unicidade por (cliente, rede): o Cardápio Digital aceita mais de um link.
    link = models.URLField(blank=True)


class ClienteContrato(models.Model):
    """🔒 Exclusivo Admin — funcionário não acessa este recurso na API."""

    cliente = models.OneToOneField(Cliente, on_delete=models.CASCADE, related_name="contrato")
    valor = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    inicio = models.DateField(null=True, blank=True)
    fim = models.DateField(null=True, blank=True)
    arquivo_url = models.URLField("URL do arquivo do contrato", blank=True)

    # NOTA (vista no README/Figma, ainda não fechada com o time):
    # o preenchimento do contrato passou a gerar lançamentos financeiros
    # automáticos no Figma mais recente. Isso implica um módulo financeiro
    # que AINDA NÃO existe na modelagem — proposital, aguardando decisão
    # de escopo antes de criar tabelas de lançamentos/parcelas.


class ClienteVisibilidade(models.Model):
    class Tipo(models.TextChoices):
        TODOS = "todos", "Todos do workspace"
        PERSONALIZADO = "personalizado", "Personalizado"

    cliente = models.OneToOneField(Cliente, on_delete=models.CASCADE, related_name="visibilidade")
    tipo = models.CharField(max_length=20, choices=Tipo.choices, default=Tipo.TODOS)
    usuarios = models.ManyToManyField(
        settings.AUTH_USER_MODEL, blank=True, related_name="clientes_visiveis"
    )


class ClienteInformacaoImportante(models.Model):
    """🔒 Exclusivo Admin. Substitui o antigo campo 'Notas internas'."""

    cliente = models.ForeignKey(Cliente, on_delete=models.CASCADE, related_name="informacoes_importantes")
    titulo = models.CharField(max_length=200)
    texto = models.TextField()
    criado_por = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True)
    criado_em = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-criado_em"]


class ClienteRegraRecorrente(models.Model):
    class Tipo(models.TextChoices):
        NAO_ABRE = "nao_abre", "Não Abre"
        FERIAS_ESPECIAIS = "ferias_especiais", "Férias Especiais"

    cliente = models.ForeignKey(Cliente, on_delete=models.CASCADE, related_name="regras_recorrentes")
    tipo = models.CharField(max_length=20, choices=Tipo.choices)
    dia_semana = models.PositiveSmallIntegerField(null=True, blank=True, help_text="0=segunda ... 6=domingo")
    data_inicio = models.DateField(null=True, blank=True)
    data_fim = models.DateField(null=True, blank=True)
    label = models.CharField(max_length=100, blank=True)
