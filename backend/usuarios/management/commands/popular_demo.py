"""Popula o banco com uma agência fictícia (Lumen Studio) para demonstração e prints.

Tudo aqui é inventado: pessoas, restaurantes, temas e datas (relativas a hoje).
Uso (só em desenvolvimento, com DEBUG=True):  python manage.py popular_demo
"""

from datetime import date, time, timedelta

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from captacao.models import CaptacaoCriterio, CaptacaoItem, CaptacaoItemCheck, CaptacaoSessao
from clientes.models import Cliente, ClienteContrato, ClienteRede
from conteudos.models import Conteudo
from fila_edicao.models import ConteudoEdicao, FilaEdicaoTag
from usuarios.models import Usuario

SENHA = "demo-lumen-123"

EQUIPE = [
    ("marina@lumen.demo", "Marina", "Alves", Usuario.Papel.ADMIN),
    ("caio@lumen.demo", "Caio", "Ramos", Usuario.Papel.FUNCIONARIO),
    ("duda@lumen.demo", "Duda", "Teixeira", Usuario.Papel.FUNCIONARIO),
    ("bruno@lumen.demo", "Bruno", "Matos", Usuario.Papel.FUNCIONARIO),
]

# nome, @, segmento, cidade/UF, cor, valor do contrato
CLIENTES = [
    ("Cantina Bella Massa", "@cantinabellamassa", "Restaurante italiano", "Campinas", "SP", "#c0392b", 2400),
    ("Burger Norte", "@burgernorte", "Hamburgueria", "Londrina", "PR", "#e67e22", 1800),
    ("Sushi Kaori", "@sushikaori", "Culinária japonesa", "Santos", "SP", "#16a085", 2900),
    ("Padaria Pão de Ouro", "@paodeouro.padaria", "Padaria e café", "Sorocaba", "SP", "#b9770e", 1500),
    ("Café Raiz", "@cafe.raiz", "Cafeteria", "Joinville", "SC", "#6c3483", 1600),
    ("Forno Vivo Pizzaria", "@fornovivo", "Pizzaria", "Ribeirão Preto", "SP", "#2e86c1", 2100),
]

# (índice do cliente, tema, formato, tipo, status, dia relativo a hoje, hora, responsável, veiculação)
CONTEUDOS = [
    (0, "Nhoque da vovó, receita da casa", "reels", "Prato do dia", "programado", 1, "12:00", 1, "Instagram"),
    (0, "Bastidores: massa fresca de manhã", "reels", "Bastidores", "aprovado", 3, "18:30", 1, "Instagram"),
    (0, "Promoção de Natal: ceia para 6", "carrossel", "Promoção", "em_aprovacao", 5, "12:00", 2, "Instagram"),
    (0, "Carta de vinhos de dezembro", "estatico", "Institucional", "rascunho", 8, "19:00", 2, "Instagram"),
    (1, "Combo duplo com batata rústica", "reels", "Promoção", "programado", 0, "19:00", 2, "Instagram"),
    (1, "Smash burger: o ponto certo", "reels", "Educativo", "ajuste", 2, "12:00", 2, "Instagram"),
    (1, "Cardápio de fim de ano", "carrossel", "Institucional", "em_aprovacao", 4, "12:00", 1, "Instagram"),
    (1, "Milkshake de doce de leite", "story", "Prato do dia", "aprovado", 6, "15:00", 3, "Instagram"),
    (2, "Sushi de salmão grelhado", "reels", "Prato do dia", "programado", 1, "19:00", 3, "Instagram"),
    (2, "Combinado para duas pessoas", "estatico", "Promoção", "aprovado", 2, "12:00", 3, "Instagram"),
    (2, "Como fazemos o arroz do sushi", "reels", "Bastidores", "em_aprovacao", 7, "18:00", 1, "Instagram"),
    (2, "Ano novo com festival de temaki", "carrossel", "Promoção", "rascunho", 10, "12:00", 3, "Instagram"),
    (3, "Pão de queijo saindo do forno", "reels", "Prato do dia", "programado", 0, "07:30", 1, "Instagram"),
    (3, "Panetone artesanal: últimas unidades", "estatico", "Promoção", "aprovado", 3, "09:00", 2, "Instagram"),
    (3, "Café da manhã completo", "carrossel", "Institucional", "ajuste", 5, "08:00", 2, "Instagram"),
    (3, "Equipe da madrugada", "reels", "Bastidores", "rascunho", 9, "07:00", 1, "Instagram"),
    (4, "Cold brew: o novo da casa", "reels", "Lançamento", "programado", 2, "10:00", 2, "Instagram"),
    (4, "Grãos do mês: Mantiqueira", "carrossel", "Educativo", "aprovado", 4, "10:00", 3, "Instagram"),
    (4, "Receita: chocolate quente cremoso", "reels", "Educativo", "em_aprovacao", 6, "16:00", 3, "Instagram"),
    (4, "Horário especial de fim de ano", "estatico", "Aviso", "rascunho", 8, "09:00", 2, "Instagram"),
    (5, "Pizza de burrata e tomate confit", "reels", "Prato do dia", "programado", 1, "19:30", 3, "Instagram"),
    (5, "Noite da pizza em dobro", "estatico", "Promoção", "aprovado", 3, "18:00", 1, "Instagram"),
    (5, "Nosso forno a lenha por dentro", "reels", "Bastidores", "em_aprovacao", 5, "12:00", 1, "Instagram"),
    (5, "Pizza doce de Natal", "carrossel", "Lançamento", "ajuste", 7, "19:00", 2, "Instagram"),
]

# Itens atrasados (data no passado, ainda sem programar)
ATRASADOS = [
    (1, "Hambúrguer da semana", "reels", "Prato do dia", "em_aprovacao", -2, "12:00", 2, "Instagram"),
    (4, "Promoção de segunda", "estatico", "Promoção", "ajuste", -1, "10:00", 3, "Instagram"),
]

# Fila de edição: (tema do conteúdo, etapa, prioridade, prazo relativo, editor, observação)
FILA = [
    (3, "Equipe da madrugada", "Gravado mas não editado...", "alta", 4, 2, "Usar a trilha leve; legendas grandes."),
    (0, "Bastidores: massa fresca de manhã", "Editado", "media", 2, 2, "Falta só o ajuste de cor."),
    (2, "Como fazemos o arroz do sushi", "Gravado mas não editado...", "urgente", 1, 3, "Cliente quer publicar até domingo."),
    (5, "Nosso forno a lenha por dentro", "Pronto!", "media", -1, 3, ""),
    (1, "Smash burger: o ponto certo", "Editado", "baixa", 3, 2, "Ajustar o corte do segundo 12."),
]


class Command(BaseCommand):
    help = "Cria dados fictícios de demonstração (Lumen Studio). Só roda com DEBUG=True."

    @transaction.atomic
    def handle(self, *args, **opcoes):
        if not settings.DEBUG:
            raise CommandError("Este comando só roda em desenvolvimento (DEBUG=True).")
        if Cliente.objects.exists():
            self.stdout.write("O banco já tem clientes; nada foi alterado.")
            return

        hoje = date.today()
        equipe = []
        for email, nome, sobrenome, papel in EQUIPE:
            u = Usuario(email=email, username=email, first_name=nome, last_name=sobrenome, papel=papel)
            u.set_password(SENHA)
            u.ultimo_acesso = timezone.now()
            u.save()
            equipe.append(u)
        admin = equipe[0]

        clientes = []
        for nome, arroba, segmento, cidade, uf, cor, valor in CLIENTES:
            c = Cliente.objects.create(
                nome=nome, apelido=arroba, segmento=segmento, cidade=cidade, estado=uf,
                cor=cor, origem="Indicação", criado_por=admin,
            )
            ClienteRede.objects.create(cliente=c, rede="instagram", link=f"https://instagram.com/{arroba[1:]}")
            ClienteRede.objects.create(cliente=c, rede="google_meu_negocio", link="https://example.com/perfil")
            ClienteContrato.objects.create(
                cliente=c, valor=valor, inicio=hoje - timedelta(days=120), fim=hoje + timedelta(days=245)
            )
            clientes.append(c)

        por_tema = {}
        for ci, tema, fmt, tipo, status, dia, hora, resp, veic in CONTEUDOS + ATRASADOS:
            h, m = map(int, hora.split(":"))
            dp = hoje + timedelta(days=dia)
            cont = Conteudo.objects.create(
                cliente=clientes[ci], tema=tema, formato=fmt, tipo=tipo, veiculacao=veic, status=status,
                data_publicacao=dp, hora_publicacao=time(h, m), responsavel=equipe[resp],
                turno="almoco" if h < 16 else "janta",
                data_inicio=dp - timedelta(days=6), data_entrega=dp - timedelta(days=1),
            )
            por_tema[tema] = cont

        FilaEdicaoTag.garantir_padrao()
        tags = {t.nome: t for t in FilaEdicaoTag.objects.all()}
        for ci, tema, etapa, prio, prazo, editor, obs in FILA:
            cont = por_tema.get(tema) or Conteudo.objects.create(
                cliente=clientes[ci], tema=tema, formato="reels", tipo="Bastidores", veiculacao="Instagram",
                status="rascunho", responsavel=equipe[editor],
            )
            ConteudoEdicao.objects.create(
                conteudo=cont, tag_edicao=tags[etapa], editor_responsavel=equipe[editor], prioridade=prio,
                prazo=hoje + timedelta(days=prazo), observacoes=obs,
                pronto_em=timezone.now() - timedelta(days=1) if etapa == "Pronto!" else None,
            )

        criterios = list(CaptacaoCriterio.objects.filter(ativo=True).order_by("ordem"))
        sessoes = [
            (0, "Captação de dezembro", -3, "aprovada", [("Nhoque artesanal", "video"), ("Fachada e salão", "foto"), ("Massa fresca", "video")]),
            (2, "Menu de verão", -1, "aguardando_aprovacao", [("Combinado especial", "video"), ("Bancada do sushiman", "foto")]),
            (5, "Forno a lenha", 2, "rascunho", [("Pizza de burrata", "video"), ("Equipe em ação", "video")]),
        ]
        for ci, titulo, dia, status, itens in sessoes:
            s = CaptacaoSessao.objects.create(
                cliente=clientes[ci], responsavel=equipe[1], titulo=titulo, data_captacao=hoje + timedelta(days=dia),
                status=status, duracao_segundos=5400 if status != "rascunho" else None,
                aprovado_por=admin if status == "aprovada" else None,
                aprovado_em=timezone.now() if status == "aprovada" else None,
            )
            for ordem, (tema, fmt) in enumerate(itens):
                item = CaptacaoItem.objects.create(sessao=s, tema_video=tema, formato=fmt, ordem=ordem)
                for i, crit in enumerate(criterios):
                    estado = "concluido" if status != "rascunho" and (i + ordem) % 4 else "pendente"
                    CaptacaoItemCheck.objects.create(item=item, criterio=crit, estado=estado, criterio_nome=crit.nome)

        self.stdout.write(self.style.SUCCESS(
            f"Dados de demonstração criados. Login: marina@lumen.demo / {SENHA}"
        ))
