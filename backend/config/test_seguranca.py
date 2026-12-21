"""Ataques de verdade contra a API: cada teste é uma tentativa que precisa FALHAR."""
from unittest.mock import patch

from django.core.cache import cache
from django.test import TestCase
from rest_framework.test import APIClient
from rest_framework.throttling import ScopedRateThrottle
from rest_framework_simplejwt.tokens import RefreshToken

from auditoria.models import RegistroAuditoria
from captacao.models import CaptacaoSessao
from clientes.models import Cliente, ClienteVisibilidade
from conteudos.models import Conteudo
from usuarios.models import Usuario


class SegurancaBase(TestCase):
    def setUp(self):
        cache.clear()
        self.admin = Usuario.objects.create_user(username="adm", email="adm@teste.com", password="Senha-forte-123", papel="admin")
        self.ana = Usuario.objects.create_user(username="ana", email="ana@teste.com", password="Senha-forte-123")
        self.bia = Usuario.objects.create_user(username="bia", email="bia@teste.com", password="Senha-forte-123")
        self.aberto = Cliente.objects.create(nome="Aberto")
        self.restrito = Cliente.objects.create(nome="Restrito")
        vis = ClienteVisibilidade.objects.create(cliente=self.restrito, tipo="personalizado")
        vis.usuarios.set([self.bia])  # a Ana NÃO enxerga o cliente restrito

    def como(self, usuario):
        api = APIClient()
        api.force_authenticate(usuario)
        return api


class IsolamentoEntreClientesTests(SegurancaBase):
    def test_funcionario_nao_cria_conteudo_em_cliente_restrito(self):
        resp = self.como(self.ana).post("/api/conteudos/", {"cliente": self.restrito.id, "tema": "x"}, format="json")
        self.assertEqual(resp.status_code, 400)
        self.assertFalse(Conteudo.objects.filter(cliente=self.restrito).exists())

    def test_funcionario_nao_move_conteudo_para_cliente_restrito(self):
        c = Conteudo.objects.create(cliente=self.aberto, tema="a")
        resp = self.como(self.ana).patch(f"/api/conteudos/{c.id}/", {"cliente": self.restrito.id}, format="json")
        self.assertEqual(resp.status_code, 400)
        c.refresh_from_db()
        self.assertEqual(c.cliente_id, self.aberto.id)

    def test_funcionario_nao_cria_captacao_nem_item_em_cliente_restrito(self):
        api = self.como(self.ana)
        resp = api.post("/api/captacao/", {"cliente": self.restrito.id, "data_captacao": "2026-10-25"}, format="json")
        self.assertEqual(resp.status_code, 400)
        sessao = CaptacaoSessao.objects.create(cliente=self.restrito, data_captacao="2026-10-25")
        resp = api.post("/api/captacao/itens/", {"sessao": sessao.id, "tema_video": "x"}, format="json")
        self.assertEqual(resp.status_code, 400)

    def test_quem_tem_acesso_continua_criando(self):
        resp = self.como(self.bia).post("/api/conteudos/", {"cliente": self.restrito.id, "tema": "x"}, format="json")
        self.assertEqual(resp.status_code, 201, resp.data)

    def test_nao_ve_nem_lista_cliente_restrito(self):
        api = self.como(self.ana)
        self.assertEqual(api.get(f"/api/clientes/{self.restrito.id}/").status_code, 404)
        self.assertEqual(api.get("/api/clientes/").data["count"], 1)


class EscalonamentoDePrivilegioTests(SegurancaBase):
    def test_funcionario_nao_vira_admin(self):
        resp = self.como(self.ana).patch(f"/api/usuarios/{self.ana.id}/", {"papel": "admin"}, format="json")
        self.ana.refresh_from_db()
        self.assertEqual(self.ana.papel, "funcionario", resp.data)

    def test_funcionario_nao_mexe_em_outra_conta(self):
        resp = self.como(self.ana).patch(f"/api/usuarios/{self.bia.id}/", {"first_name": "X"}, format="json")
        self.assertEqual(resp.status_code, 403)

    def test_areas_so_do_admin_negam_funcionario(self):
        api = self.como(self.ana)
        for rota in ("/api/auditoria/", "/api/clientes/contratos/", "/api/clientes/informacoes-importantes/"):
            self.assertEqual(api.get(rota).status_code, 403, rota)
        self.assertEqual(api.post("/api/usuarios/", {"email": "n@teste.com"}, format="json").status_code, 403)
        self.assertEqual(api.post("/api/tarefas/", {"titulo": "x", "responsavel": self.ana.id}, format="json").status_code, 403)

    def test_sem_login_nada_abre(self):
        anonimo = APIClient()
        for rota in ("/api/clientes/", "/api/conteudos/", "/api/conteudos/metricas/resumo/", "/api/fila-edicao/",
                     "/api/captacao/", "/api/auditoria/", "/api/usuarios/", "/api/tarefas/", "/api/notificacoes/"):
            self.assertEqual(anonimo.get(rota).status_code, 401, rota)


class LoginETokensTests(SegurancaBase):
    def login(self, email, senha, api=None):
        return (api or APIClient()).post("/api/auth/login/", {"email": email, "password": senha}, format="json")

    def test_senha_digitada_no_campo_de_email_nao_vai_para_a_auditoria(self):
        self.login("MinhaSenhaSecreta123", "x")
        registro = RegistroAuditoria.objects.filter(acao="login_falhou").first()
        self.assertNotIn("MinhaSenhaSecreta123", registro.descricao)

    def test_limite_de_tentativas_por_ip(self):
        with patch.dict(ScopedRateThrottle.THROTTLE_RATES, {"login": "3/min"}):
            codigos = [self.login(f"x{i}@teste.com", "errada").status_code for i in range(5)]
        self.assertEqual(codigos[:3], [401, 401, 401])
        self.assertEqual(codigos[3:], [429, 429])

    def test_logout_bloqueia_o_refresh_token(self):
        refresh = self.login("ana@teste.com", "Senha-forte-123").data["refresh"]
        api = APIClient()
        self.assertEqual(api.post("/api/auth/refresh/", {"refresh": refresh}, format="json").status_code, 200)
        # o refresh usado na linha acima foi trocado por outro (rotação) e o antigo não vale mais
        self.assertEqual(api.post("/api/auth/refresh/", {"refresh": refresh}, format="json").status_code, 401)
        novo = self.login("ana@teste.com", "Senha-forte-123").data["refresh"]
        self.assertEqual(api.post("/api/auth/logout/", {"refresh": novo}, format="json").status_code, 204)
        self.assertEqual(api.post("/api/auth/refresh/", {"refresh": novo}, format="json").status_code, 401)

    def test_conta_desativada_perde_o_acesso_na_hora(self):
        tokens = self.login("ana@teste.com", "Senha-forte-123").data
        api = APIClient(HTTP_AUTHORIZATION=f"Bearer {tokens['access']}")
        self.assertEqual(api.get("/api/usuarios/me/").status_code, 200)
        self.como(self.admin).delete(f"/api/usuarios/{self.ana.id}/")
        self.assertEqual(api.get("/api/usuarios/me/").status_code, 401)
        self.assertEqual(APIClient().post("/api/auth/refresh/", {"refresh": tokens["refresh"]}, format="json").status_code, 401)

    def test_token_forjado_ou_alterado_e_recusado(self):
        access = str(RefreshToken.for_user(self.ana).access_token)
        adulterado = access[:-4] + ("AAAA" if not access.endswith("AAAA") else "BBBB")
        self.assertEqual(APIClient(HTTP_AUTHORIZATION=f"Bearer {adulterado}").get("/api/clientes/").status_code, 401)
        self.assertEqual(APIClient(HTTP_AUTHORIZATION="Bearer abc.def.ghi").get("/api/clientes/").status_code, 401)

    def test_injecao_sql_nos_filtros_e_inofensiva(self):
        api = self.como(self.admin)
        resp = api.get("/api/clientes/", {"search": "' OR 1=1; DROP TABLE clientes_cliente;--", "segmento": "x' OR '1'='1"})
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["count"], 0)
        self.assertEqual(Cliente.objects.count(), 2)
