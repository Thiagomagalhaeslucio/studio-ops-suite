from datetime import timedelta
from io import StringIO

from django.core.management import call_command
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from captacao.models import CaptacaoSessao
from clientes.models import Cliente
from clientes.serializers import ClienteSerializer
from conteudos.models import Conteudo
from usuarios.models import Usuario


class ClienteSerializerValidationTests(TestCase):
    def test_nome_e_o_unico_campo_obrigatorio(self):
        # E-mail e WhatsApp deixaram de ser obrigatórios (pedido do usuário) —
        # um cliente pode ser cadastrado só com o nome.
        serializer = ClienteSerializer(data={
            "nome": "Empresa Teste",
            "status": "ativo",
        })

        self.assertTrue(serializer.is_valid(), serializer.errors)
        self.assertNotIn("email", serializer.errors)


class EditarClienteComRedesTests(TestCase):
    """PATCH do cliente com redes/WhatsApps já existentes."""

    def setUp(self):
        from rest_framework.test import APIClient
        from usuarios.models import Usuario

        self.usuario = Usuario.objects.create_user(
            username="func_redes",
            email="func_redes@teste.com",
            password="senha-teste-123",
        )
        self.api = APIClient()
        self.api.force_authenticate(self.usuario)
        resp = self.api.post(
            "/api/clientes/",
            {
                "nome": "Cliente Redes",
                "status": "ativo",
                "redes": [{"rede": "instagram", "link": "https://instagram.com/antigo"}],
                "whatsapps": [
                    {"numero": "(11) 99999-9999", "rotulo": "Comercial", "principal": True}
                ],
            },
            format="json",
        )
        self.assertEqual(resp.status_code, 201, resp.data)
        self.cliente = resp.data

    def test_atualiza_rede_existente_sem_erro(self):
        rede = self.cliente["redes"][0]
        resp = self.api.patch(
            f"/api/clientes/{self.cliente['id']}/",
            {
                "redes": [
                    {
                        "id": rede["id"],
                        "rede": "instagram",
                        "link": "https://instagram.com/novo",
                    }
                ]
            },
            format="json",
        )

        self.assertEqual(resp.status_code, 200, resp.data)
        self.assertEqual(len(resp.data["redes"]), 1)
        self.assertEqual(resp.data["redes"][0]["id"], rede["id"])
        self.assertEqual(resp.data["redes"][0]["link"], "https://instagram.com/novo")

    def test_whatsapp_mantem_id_ao_editar(self):
        whats = self.cliente["whatsapps"][0]
        resp = self.api.patch(
            f"/api/clientes/{self.cliente['id']}/",
            {
                "whatsapps": [
                    {
                        "id": whats["id"],
                        "numero": "(11) 98888-8888",
                        "rotulo": "Comercial",
                        "principal": True,
                    }
                ]
            },
            format="json",
        )

        self.assertEqual(resp.status_code, 200, resp.data)
        self.assertEqual(resp.data["whatsapps"][0]["id"], whats["id"])
        self.assertEqual(resp.data["whatsapps"][0]["numero"], "(11) 98888-8888")

    def test_requer_nome_ao_criar_cliente(self):
        serializer = ClienteSerializer(data={"status": "ativo"})

        self.assertFalse(serializer.is_valid())
        self.assertIn("nome", serializer.errors)

    def test_aceita_multiplos_whatsapps(self):
        serializer = ClienteSerializer(data={
            "nome": "Empresa Teste",
            "status": "ativo",
            "whatsapps": [
                {"numero": "(11) 99999-9999", "rotulo": "Comercial", "principal": True},
                {"numero": "(11) 98888-8888", "rotulo": "Responsável", "principal": False},
            ],
        })

        self.assertTrue(serializer.is_valid(), serializer.errors)

    def test_aceita_varios_links_de_cardapio_digital(self):
        resp = self.api.patch(
            f"/api/clientes/{self.cliente['id']}/",
            {
                "redes": [
                    {"id": self.cliente["redes"][0]["id"], "rede": "instagram", "link": "https://instagram.com/antigo"},
                    {"rede": "cardapio_digital", "link": "https://cardapio.com/a"},
                    {"rede": "cardapio_digital", "link": "https://cardapio.com/b"},
                ]
            },
            format="json",
        )
        self.assertEqual(resp.status_code, 200, resp.data)
        links = sorted(r["link"] for r in resp.data["redes"] if r["rede"] == "cardapio_digital")
        self.assertEqual(links, ["https://cardapio.com/a", "https://cardapio.com/b"])


class ClienteExclusaoSuaveTests(TestCase):
    def setUp(self):
        self.admin = Usuario.objects.create_user(
            username="admin_lix", email="admin_lix@teste.com", password="senha-teste-123", papel="admin"
        )
        self.func = Usuario.objects.create_user(username="func_lix", email="func_lix@teste.com", password="senha-teste-123")
        self.api = APIClient()
        self.api.force_authenticate(self.admin)
        self.api_func = APIClient()
        self.api_func.force_authenticate(self.func)
        self.cliente = Cliente.objects.create(nome="Salão da Ana")
        self.conteudo = Conteudo.objects.create(cliente=self.cliente, tema="Vídeo do salão")
        self.sessao = CaptacaoSessao.objects.create(cliente=self.cliente, data_captacao="2026-10-05")

    def test_delete_nao_apaga_so_preenche_excluido_em(self):
        resp = self.api.delete(f"/api/clientes/{self.cliente.id}/")
        self.assertEqual(resp.status_code, 204)
        self.cliente.refresh_from_db()
        self.assertIsNotNone(self.cliente.excluido_em)

    def test_cliente_excluido_some_das_listagens_e_o_que_depende_dele_tambem(self):
        self.api.delete(f"/api/clientes/{self.cliente.id}/")
        self.assertEqual(self.api.get("/api/clientes/").data["count"], 0)
        self.assertEqual(self.api.get(f"/api/clientes/{self.cliente.id}/").status_code, 404)
        self.assertEqual(self.api.get("/api/conteudos/").data["count"], 0)
        self.assertEqual(self.api.get("/api/captacao/").data["count"], 0)

    def test_lixeira_lista_so_excluidos_com_excluido_em(self):
        Cliente.objects.create(nome="Outro")
        self.api.delete(f"/api/clientes/{self.cliente.id}/")
        resp = self.api.get("/api/clientes/", {"excluidos": "1"})
        self.assertEqual([c["nome"] for c in resp.data["results"]], ["Salão da Ana"])
        self.assertIsNotNone(resp.data["results"][0]["excluido_em"])
        self.assertEqual(self.api.get("/api/clientes/").data["count"], 1)

    def test_restaurar_traz_tudo_de_volta(self):
        self.api.delete(f"/api/clientes/{self.cliente.id}/")
        resp = self.api.post(f"/api/clientes/{self.cliente.id}/restaurar/")
        self.assertEqual(resp.status_code, 200)
        self.assertIsNone(resp.data["excluido_em"])
        self.assertEqual(self.api.get("/api/clientes/").data["count"], 1)
        self.assertEqual(self.api.get("/api/conteudos/").data["count"], 1)

    def test_funcionario_nao_exclui_nao_restaura_nem_ve_a_lixeira(self):
        self.assertEqual(self.api_func.delete(f"/api/clientes/{self.cliente.id}/").status_code, 403)
        self.api.delete(f"/api/clientes/{self.cliente.id}/")
        self.assertEqual(self.api_func.post(f"/api/clientes/{self.cliente.id}/restaurar/").status_code, 403)
        self.assertEqual(self.api_func.get("/api/clientes/", {"excluidos": "1"}).data["count"], 0)

    def test_nao_restaura_cliente_que_nao_esta_na_lixeira(self):
        self.assertEqual(self.api.post(f"/api/clientes/{self.cliente.id}/restaurar/").status_code, 404)

    def test_comando_apaga_so_os_excluidos_ha_mais_de_60_dias(self):
        velho = Cliente.objects.create(nome="Velho", excluido_em=timezone.now() - timedelta(days=61))
        Conteudo.objects.create(cliente=velho, tema="Some junto")
        recente = Cliente.objects.create(nome="Recente", excluido_em=timezone.now() - timedelta(days=10))
        call_command("limpar_clientes_excluidos", stdout=StringIO())
        self.assertFalse(Cliente.objects.filter(pk=velho.pk).exists())
        self.assertFalse(Conteudo.objects.filter(tema="Some junto").exists())
        self.assertTrue(Cliente.objects.filter(pk=recente.pk).exists())
        self.assertTrue(Cliente.objects.filter(pk=self.cliente.pk).exists())


class ClienteCorDoAvatarTests(TestCase):
    """Cor do avatar do cliente: vazia = automática (o front calcula pelo id); senão um hex #RRGGBB."""

    def setUp(self):
        self.usuario = Usuario.objects.create_user(
            username="func_cor", email="func_cor@teste.com", password="senha-teste-123"
        )
        self.api = APIClient(HTTP_HOST="localhost")
        self.api.force_authenticate(self.usuario)
        self.cliente = Cliente.objects.create(nome="Cliente Cor")

    def _patch(self, cor):
        return self.api.patch(f"/api/clientes/{self.cliente.id}/", {"cor": cor}, format="json")

    def test_cliente_novo_nasce_sem_cor(self):
        self.assertEqual(self.api.get(f"/api/clientes/{self.cliente.id}/").json()["cor"], "")

    def test_salva_cor_valida(self):
        resp = self._patch("#3B82F6")
        self.assertEqual(resp.status_code, 200)
        self.cliente.refresh_from_db()
        self.assertEqual(self.cliente.cor, "#3B82F6")

    def test_volta_para_automatica_com_vazio(self):
        self._patch("#3B82F6")
        self.assertEqual(self._patch("").status_code, 200)
        self.cliente.refresh_from_db()
        self.assertEqual(self.cliente.cor, "")

    def test_recusa_cor_invalida(self):
        for ruim in ["azul", "#12345", "#GGGGGG", "3B82F6", "red; background:url(x)"]:
            with self.subTest(cor=ruim):
                self.assertEqual(self._patch(ruim).status_code, 400)
        self.cliente.refresh_from_db()
        self.assertEqual(self.cliente.cor, "")
