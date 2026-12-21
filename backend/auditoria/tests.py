from datetime import timedelta
from io import StringIO

from django.core.cache import cache
from django.core.management import call_command
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from auditoria.models import RegistroAuditoria
from captacao.models import CaptacaoCriterio, CaptacaoSessao
from clientes.models import Cliente, ClienteContrato
from conteudos.models import Conteudo
from usuarios.models import Usuario


class AuditoriaBase(TestCase):
    def setUp(self):
        self.admin = Usuario.objects.create_user(
            username="admin_aud", email="admin_aud@teste.com", password="senha-teste-123", papel="admin"
        )
        self.func = Usuario.objects.create_user(
            username="func_aud", email="func_aud@teste.com", password="senha-teste-123"
        )
        self.api = APIClient()
        self.api.force_authenticate(self.admin)
        self.cliente = Cliente.objects.create(nome="Diegos")

    def ultimo(self):
        return RegistroAuditoria.objects.first()


class RegistroDeAcoesTests(AuditoriaBase):
    def test_criar_e_apagar_conteudo(self):
        resp = self.api.post("/api/conteudos/", {"cliente": self.cliente.id, "tema": "Bastidores do salão"}, format="json")
        self.assertEqual(resp.status_code, 201, resp.data)
        r = self.ultimo()
        self.assertEqual((r.usuario, r.acao, r.tipo, r.objeto_id), (self.admin, "criou", "conteudo", resp.data["id"]))
        self.assertEqual(r.descricao, "criou o conteúdo 'Bastidores do salão' do cliente Diegos")

        self.api.delete(f"/api/conteudos/{resp.data['id']}/")
        r = self.ultimo()
        self.assertEqual((r.acao, r.tipo), ("apagou", "conteudo"))
        self.assertEqual(r.descricao, "apagou o conteúdo 'Bastidores do salão' do cliente Diegos")

    def test_criar_excluir_e_restaurar_cliente(self):
        resp = self.api.post("/api/clientes/", {"nome": "Novo Cliente"}, format="json")
        self.assertEqual(resp.status_code, 201, resp.data)
        self.assertEqual(self.ultimo().descricao, "criou o cliente 'Novo Cliente'")
        self.api.delete(f"/api/clientes/{resp.data['id']}/")
        r = self.ultimo()
        self.assertEqual((r.acao, r.descricao), ("excluiu", "excluiu o cliente 'Novo Cliente'"))
        self.api.post(f"/api/clientes/{resp.data['id']}/restaurar/")
        r = self.ultimo()
        self.assertEqual((r.acao, r.descricao), ("restaurou", "restaurou o cliente 'Novo Cliente'"))

    def test_editar_conteudo_nao_registra(self):
        c = Conteudo.objects.create(cliente=self.cliente, tema="X")
        self.api.patch(f"/api/conteudos/{c.id}/", {"tema": "Y"}, format="json")
        self.assertEqual(RegistroAuditoria.objects.count(), 0)

    def test_informacao_importante_e_criterio(self):
        resp = self.api.post(
            "/api/clientes/informacoes-importantes/",
            {"cliente": self.cliente.id, "titulo": "Senha do Wi-Fi", "texto": "abc"},
            format="json",
        )
        self.assertEqual(resp.status_code, 201, resp.data)
        self.assertEqual(self.ultimo().tipo, "info_importante")

        criterio = CaptacaoCriterio.objects.create(nome="Áudio", ordem=1)
        self.api.delete(f"/api/captacao/criterios/{criterio.id}/")
        r = self.ultimo()
        self.assertEqual((r.acao, r.tipo, r.descricao), ("apagou", "criterio", "apagou o critério 'Áudio' da captação"))
        self.assertEqual(RegistroAuditoria.objects.filter(tipo="criterio").count(), 1)

    def test_aprovar_captacao(self):
        sessao = CaptacaoSessao.objects.create(cliente=self.cliente, data_captacao="2026-10-05")
        resp = self.api.post(f"/api/captacao/{sessao.id}/aprovar/")
        self.assertEqual(resp.status_code, 200, resp.data)
        r = self.ultimo()
        self.assertEqual((r.acao, r.tipo, r.usuario), ("aprovou", "captacao", self.admin))
        self.assertEqual(r.descricao, "aprovou a captação de 05/10/2026 do cliente Diegos")


class ContratoAuditoriaTests(AuditoriaBase):
    def test_criar_alterar_e_apagar_contrato(self):
        resp = self.api.post(
            "/api/clientes/contratos/", {"cliente": self.cliente.id, "valor": "1000.00"}, format="json"
        )
        self.assertEqual(resp.status_code, 201, resp.data)
        r = self.ultimo()
        self.assertEqual((r.acao, r.tipo), ("criou", "contrato"))
        self.assertEqual(r.detalhes["depois"]["valor"], "1000.00")

        self.api.patch(f"/api/clientes/contratos/{resp.data['id']}/", {"valor": "1500.00"}, format="json")
        r = self.ultimo()
        self.assertEqual(r.acao, "alterou")
        self.assertEqual(r.detalhes, {"antes": {"valor": "1000.00"}, "depois": {"valor": "1500.00"}})

        self.api.delete(f"/api/clientes/contratos/{resp.data['id']}/")
        r = self.ultimo()
        self.assertEqual((r.acao, r.descricao), ("apagou", "apagou o contrato do cliente Diegos"))

    def test_patch_sem_mudanca_nao_registra(self):
        contrato = ClienteContrato.objects.create(cliente=self.cliente, valor="10.00")
        self.api.patch(f"/api/clientes/contratos/{contrato.id}/", {"valor": "10.00"}, format="json")
        self.assertEqual(RegistroAuditoria.objects.count(), 0)


class LoginAuditoriaTests(AuditoriaBase):
    def setUp(self):
        super().setUp()
        cache.clear()  # zera o limite de logins por IP

    def test_login_com_sucesso_e_falha(self):
        anonimo = APIClient()
        resp = anonimo.post("/api/auth/login/", {"email": "func_aud@teste.com", "password": "senha-teste-123"}, format="json")
        self.assertEqual(resp.status_code, 200)
        r = self.ultimo()
        self.assertEqual((r.acao, r.tipo, r.usuario), ("login", "sessao", self.func))

        resp = anonimo.post("/api/auth/login/", {"email": "func_aud@teste.com", "password": "errada"}, format="json")
        self.assertEqual(resp.status_code, 401)
        r = self.ultimo()
        self.assertEqual((r.acao, r.usuario), ("login_falhou", None))
        self.assertIn("func_aud@teste.com", r.descricao)


class ApiAuditoriaTests(AuditoriaBase):
    def test_somente_admin_le(self):
        func = APIClient()
        func.force_authenticate(self.func)
        self.assertEqual(func.get("/api/auditoria/").status_code, 403)
        self.assertEqual(self.api.get("/api/auditoria/").status_code, 200)

    def test_somente_leitura(self):
        r = RegistroAuditoria.objects.create(acao="criou", tipo="cliente", descricao="x")
        self.assertEqual(self.api.post("/api/auditoria/", {}, format="json").status_code, 405)
        self.assertEqual(self.api.patch(f"/api/auditoria/{r.id}/", {}, format="json").status_code, 405)
        self.assertEqual(self.api.delete(f"/api/auditoria/{r.id}/").status_code, 405)

    def test_filtros_e_busca(self):
        RegistroAuditoria.objects.create(usuario=self.admin, acao="criou", tipo="cliente", descricao="criou o cliente 'Alfa'")
        RegistroAuditoria.objects.create(usuario=self.func, acao="apagou", tipo="conteudo", descricao="apagou o conteúdo 'Beta'")
        antigo = RegistroAuditoria.objects.create(usuario=self.func, acao="criou", tipo="conteudo", descricao="velho")
        RegistroAuditoria.objects.filter(pk=antigo.pk).update(criado_em=timezone.now() - timedelta(days=10))

        def quantos(**params):
            return self.api.get("/api/auditoria/", params).data["count"]

        self.assertEqual(quantos(), 3)
        self.assertEqual(quantos(usuario=self.func.id), 2)
        self.assertEqual(quantos(acao="apagou"), 1)
        self.assertEqual(quantos(tipo="conteudo"), 2)
        self.assertEqual(quantos(search="alfa"), 1)
        self.assertEqual(quantos(desde=timezone.localdate().isoformat()), 2)
        self.assertEqual(quantos(ate=(timezone.localdate() - timedelta(days=5)).isoformat()), 1)

    def test_mais_novo_primeiro(self):
        a = RegistroAuditoria.objects.create(acao="criou", tipo="cliente", descricao="a")
        b = RegistroAuditoria.objects.create(acao="criou", tipo="cliente", descricao="b")
        ids = [x["id"] for x in self.api.get("/api/auditoria/").data["results"]]
        self.assertEqual(ids, [b.id, a.id])


class LimparAuditoriaTests(TestCase):
    def test_apaga_so_os_antigos(self):
        novo = RegistroAuditoria.objects.create(acao="criou", tipo="cliente", descricao="novo")
        velho = RegistroAuditoria.objects.create(acao="criou", tipo="cliente", descricao="velho")
        RegistroAuditoria.objects.filter(pk=velho.pk).update(criado_em=timezone.now() - timedelta(days=61))
        call_command("limpar_auditoria", stdout=StringIO())
        self.assertEqual(list(RegistroAuditoria.objects.values_list("pk", flat=True)), [novo.pk])
