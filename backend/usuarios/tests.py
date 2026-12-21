import re
from datetime import timedelta
from unittest.mock import patch

from django.core import mail
from django.core.cache import cache
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient
from rest_framework.throttling import ScopedRateThrottle

from auditoria.models import RegistroAuditoria
from captacao.models import CaptacaoSessao
from clientes.models import Cliente, ClienteVisibilidade
from conteudos.models import Conteudo
from usuarios.models import Usuario


class VisibilidadePorClienteTests(TestCase):
    def setUp(self):
        self.admin = Usuario.objects.create_user(
            username="admin_vis", email="admin_vis@teste.com", password="senha-teste-123", papel="admin"
        )
        self.ana = Usuario.objects.create_user(username="ana_vis", email="ana_vis@teste.com", password="senha-teste-123")
        self.bia = Usuario.objects.create_user(username="bia_vis", email="bia_vis@teste.com", password="senha-teste-123")

        self.sem_regra = Cliente.objects.create(nome="Sem regra")
        self.todos = Cliente.objects.create(nome="Todos")
        ClienteVisibilidade.objects.create(cliente=self.todos, tipo="todos")
        self.so_ana = Cliente.objects.create(nome="Só Ana")
        ClienteVisibilidade.objects.create(cliente=self.so_ana, tipo="personalizado").usuarios.set([self.ana])
        self.vazio = Cliente.objects.create(nome="Personalizado vazio")
        ClienteVisibilidade.objects.create(cliente=self.vazio, tipo="personalizado")

        for cliente in (self.sem_regra, self.so_ana):
            Conteudo.objects.create(cliente=cliente, tema=f"Vídeo {cliente.nome}")
            CaptacaoSessao.objects.create(cliente=cliente, data_captacao="2026-10-05")

    def api(self, usuario):
        api = APIClient()
        api.force_authenticate(usuario)
        return api

    def nomes(self, usuario, url, campo="nome"):
        resp = self.api(usuario).get(url)
        self.assertEqual(resp.status_code, 200)
        return sorted(item[campo] for item in resp.data["results"])

    def test_admin_ve_todos_os_clientes(self):
        self.assertEqual(len(self.nomes(self.admin, "/api/clientes/")), 4)

    def test_funcionario_ve_so_os_liberados(self):
        self.assertEqual(self.nomes(self.ana, "/api/clientes/"), ["Sem regra", "Só Ana", "Todos"])
        self.assertEqual(self.nomes(self.bia, "/api/clientes/"), ["Sem regra", "Todos"])

    def test_cliente_escondido_da_404_no_detalhe(self):
        self.assertEqual(self.api(self.bia).get(f"/api/clientes/{self.so_ana.id}/").status_code, 404)
        self.assertEqual(self.api(self.ana).get(f"/api/clientes/{self.so_ana.id}/").status_code, 200)

    def test_conteudos_e_captacoes_do_cliente_escondido_somem(self):
        self.assertEqual(self.nomes(self.bia, "/api/conteudos/", "tema"), ["Vídeo Sem regra"])
        self.assertEqual(self.nomes(self.ana, "/api/conteudos/", "tema"), ["Vídeo Sem regra", "Vídeo Só Ana"])
        self.assertEqual(self.api(self.bia).get("/api/captacao/").data["count"], 1)
        self.assertEqual(self.api(self.ana).get("/api/captacao/").data["count"], 2)
        self.assertEqual(self.api(self.admin).get("/api/captacao/").data["count"], 2)

    def test_sem_duplicar_quando_ha_varios_usuarios_na_lista(self):
        self.so_ana.visibilidade.usuarios.add(self.bia)
        self.assertEqual(self.nomes(self.ana, "/api/clientes/").count("Só Ana"), 1)


class RecuperacaoDeSenhaTests(TestCase):
    ESQUECI = "/api/auth/senha/esqueci/"
    REDEFINIR = "/api/auth/senha/redefinir/"

    def setUp(self):
        cache.clear()  # zera o limite de tentativas entre os testes
        self.usuario = Usuario.objects.create_user(
            username="rec", email="rec@teste.com", password="senha-antiga-123"
        )
        self.api = APIClient()

    def pedir_link(self):
        self.api.post(self.ESQUECI, {"email": "rec@teste.com"}, format="json")
        corpo = mail.outbox[-1].body
        return re.search(r"uid=([^&\s]+)&token=([^\s]+)", corpo).groups()

    def test_envia_email_com_link(self):
        resp = self.api.post(self.ESQUECI, {"email": "REC@teste.com"}, format="json")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(mail.outbox[0].to, ["rec@teste.com"])
        self.assertIn("/redefinir-senha?uid=", mail.outbox[0].body)

    def test_email_desconhecido_responde_igual_e_nao_envia(self):
        resp = self.api.post(self.ESQUECI, {"email": "naoexiste@teste.com"}, format="json")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(len(mail.outbox), 0)

    def test_redefine_a_senha_e_o_link_nao_vale_duas_vezes(self):
        uid, token = self.pedir_link()
        dados = {"uid": uid, "token": token, "nova_senha": "outra-senha-456"}
        self.assertEqual(self.api.post(self.REDEFINIR, dados, format="json").status_code, 200)
        self.usuario.refresh_from_db()
        self.assertTrue(self.usuario.check_password("outra-senha-456"))
        self.assertEqual(self.api.post(self.REDEFINIR, dados, format="json").status_code, 400)

        login = self.api.post("/api/auth/login/", {"email": "rec@teste.com", "password": "outra-senha-456"}, format="json")
        self.assertEqual(login.status_code, 200)

    def test_token_ou_uid_invalidos(self):
        uid, _ = self.pedir_link()
        for dados in (
            {"uid": uid, "token": "lixo", "nova_senha": "outra-senha-456"},
            {"uid": "lixo", "token": "lixo", "nova_senha": "outra-senha-456"},
        ):
            self.assertEqual(self.api.post(self.REDEFINIR, dados, format="json").status_code, 400)
        self.usuario.refresh_from_db()
        self.assertTrue(self.usuario.check_password("senha-antiga-123"))

    def test_senha_fraca_e_recusada(self):
        uid, token = self.pedir_link()
        resp = self.api.post(self.REDEFINIR, {"uid": uid, "token": token, "nova_senha": "123"}, format="json")
        self.assertEqual(resp.status_code, 400)
        self.assertIn("nova_senha", resp.data)

    def test_limite_de_pedidos(self):
        codigos = [self.api.post(self.ESQUECI, {"email": "rec@teste.com"}, format="json").status_code for _ in range(6)]
        self.assertEqual(codigos, [200] * 5 + [429])


class CadastroDeFuncionarioTests(TestCase):
    NOVO = {"first_name": "Maria", "last_name": "Silva", "email": "maria@teste.com"}

    def setUp(self):
        cache.clear()  # zera o limite de logins por IP entre os testes
        self.admin = Usuario.objects.create_user(
            username="adm_cad", email="adm_cad@teste.com", password="senha-segura-1", papel=Usuario.Papel.ADMIN
        )
        self.funcionario = Usuario.objects.create_user(
            username="func_cad", email="func_cad@teste.com", password="senha-segura-2"
        )
        self.api = APIClient()

    def cadastrar(self, dados=None):
        self.api.force_authenticate(self.admin)
        return self.api.post("/api/usuarios/", dados or self.NOVO, format="json")

    def senha_do_email(self):
        return re.search(r"Senha temporária: (\S+)", mail.outbox[-1].body).group(1)

    def test_admin_cadastra_e_a_senha_vai_so_por_email(self):
        resp = self.cadastrar()

        self.assertEqual(resp.status_code, 201, resp.data)
        self.assertNotIn("password", resp.data)
        self.assertTrue(resp.data["deve_trocar_senha"])
        self.assertEqual(resp.data["papel"], "funcionario")
        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(mail.outbox[0].to, ["maria@teste.com"])
        senha = self.senha_do_email()
        self.assertNotIn(senha, str(resp.data))
        self.assertTrue(Usuario.objects.get(email="maria@teste.com").check_password(senha))

    def test_funcionario_nao_cadastra(self):
        self.api.force_authenticate(self.funcionario)
        resp = self.api.post("/api/usuarios/", self.NOVO, format="json")
        self.assertEqual(resp.status_code, 403)
        self.assertEqual(len(mail.outbox), 0)

    def test_exige_nome_sobrenome_e_email_unico(self):
        self.assertEqual(self.cadastrar({"email": "x@teste.com"}).status_code, 400)
        self.cadastrar()
        resp = self.cadastrar({**self.NOVO, "email": "MARIA@teste.com"})
        self.assertEqual(resp.status_code, 400)
        self.assertIn("email", resp.data)

    def test_se_o_email_falhar_a_conta_nao_e_criada(self):
        from unittest import mock

        with mock.patch("usuarios.views.enviar_acesso", side_effect=OSError("smtp fora do ar")):
            resp = self.cadastrar()
        self.assertEqual(resp.status_code, 502)
        self.assertFalse(Usuario.objects.filter(email="maria@teste.com").exists())

    def test_primeiro_acesso_troca_a_senha(self):
        self.cadastrar()
        temporaria = self.senha_do_email()
        login = APIClient().post("/api/auth/login/", {"email": "maria@teste.com", "password": temporaria}, format="json")
        self.assertEqual(login.status_code, 200)

        maria = APIClient()
        maria.credentials(HTTP_AUTHORIZATION=f"Bearer {login.data['access']}")
        self.assertTrue(maria.get("/api/usuarios/me/").data["deve_trocar_senha"])

        resp = maria.post(
            "/api/usuarios/trocar-senha/",
            {"senha_atual": temporaria, "nova_senha": "minha-senha-forte-77"},
            format="json",
        )

        self.assertEqual(resp.status_code, 200, resp.data)
        self.assertFalse(maria.get("/api/usuarios/me/").data["deve_trocar_senha"])
        novo = APIClient().post("/api/auth/login/", {"email": "maria@teste.com", "password": "minha-senha-forte-77"}, format="json")
        self.assertEqual(novo.status_code, 200)

    def test_trocar_senha_recusa_atual_errada_igual_e_fraca(self):
        self.api.force_authenticate(self.funcionario)
        url = "/api/usuarios/trocar-senha/"
        erradas = [
            {"senha_atual": "errada", "nova_senha": "minha-senha-forte-77"},
            {"senha_atual": "senha-segura-2", "nova_senha": "senha-segura-2"},
            {"senha_atual": "senha-segura-2", "nova_senha": "123"},
        ]
        for dados in erradas:
            self.assertEqual(self.api.post(url, dados, format="json").status_code, 400, dados)

    def test_redefinir_senha_por_email_tambem_libera_a_conta(self):
        self.cadastrar()
        maria = Usuario.objects.get(email="maria@teste.com")
        from django.contrib.auth.tokens import default_token_generator
        from django.utils.encoding import force_bytes
        from django.utils.http import urlsafe_base64_encode

        resp = APIClient().post(
            "/api/auth/senha/redefinir/",
            {
                "uid": urlsafe_base64_encode(force_bytes(maria.pk)),
                "token": default_token_generator.make_token(maria),
                "nova_senha": "outra-senha-forte-88",
            },
            format="json",
        )
        self.assertEqual(resp.status_code, 200, resp.data)
        maria.refresh_from_db()
        self.assertFalse(maria.deve_trocar_senha)

    def test_senha_temporaria_bloqueia_o_resto_da_api_ate_trocar(self):
        self.cadastrar()
        temporaria = self.senha_do_email()
        login = APIClient().post("/api/auth/login/", {"email": "maria@teste.com", "password": temporaria}, format="json")
        maria = APIClient()
        maria.credentials(HTTP_AUTHORIZATION=f"Bearer {login.data['access']}")

        for url in ("/api/clientes/", "/api/conteudos/", "/api/usuarios/"):
            self.assertEqual(maria.get(url).status_code, 403, url)
        self.assertEqual(maria.get("/api/usuarios/me/").status_code, 200)

        maria.post(
            "/api/usuarios/trocar-senha/",
            {"senha_atual": temporaria, "nova_senha": "minha-senha-forte-77"},
            format="json",
        )
        self.assertEqual(maria.get("/api/clientes/").status_code, 200)


class GestaoDeEquipeTests(TestCase):
    def setUp(self):
        cache.clear()  # zera o limite de logins por IP entre os testes
        self.admin = Usuario.objects.create_user(
            username="adm_eq", email="adm_eq@teste.com", password="senha-segura-1", papel=Usuario.Papel.ADMIN
        )
        self.ana = Usuario.objects.create_user(
            username="ana_eq", email="ana_eq@teste.com", password="senha-segura-2", first_name="Ana", last_name="Lima"
        )
        self.bia = Usuario.objects.create_user(username="bia_eq", email="bia_eq@teste.com", password="senha-segura-3")

    def como(self, usuario):
        api = APIClient()
        api.force_authenticate(usuario)
        return api

    def login(self, email="ana_eq@teste.com", senha="senha-segura-2"):
        return APIClient().post("/api/auth/login/", {"email": email, "password": senha}, format="json")

    def errar(self, vezes, email="ana_eq@teste.com"):
        return [self.login(email, "errada").status_code for _ in range(vezes)]

    # --- permissões de edição ---

    def test_funcionario_nao_se_promove_nem_edita_outro(self):
        api = self.como(self.ana)
        resp = api.patch(f"/api/usuarios/{self.ana.pk}/", {"papel": "admin", "first_name": "Ana Maria"}, format="json")
        self.assertEqual(resp.status_code, 200, resp.data)
        self.ana.refresh_from_db()
        self.assertEqual(self.ana.papel, "funcionario")
        self.assertEqual(self.ana.first_name, "Ana Maria")
        self.assertEqual(api.patch(f"/api/usuarios/{self.bia.pk}/", {"first_name": "X"}, format="json").status_code, 403)
        self.assertEqual(api.delete(f"/api/usuarios/{self.bia.pk}/").status_code, 403)
        self.assertEqual(api.post(f"/api/usuarios/{self.bia.pk}/desbloquear/").status_code, 403)

    def test_funcionario_nao_troca_o_proprio_email(self):
        self.como(self.ana).patch(f"/api/usuarios/{self.ana.pk}/", {"email": "novo@teste.com"}, format="json")
        self.ana.refresh_from_db()
        self.assertEqual(self.ana.email, "ana_eq@teste.com")

    def test_admin_edita_nome_email_e_papel_dos_outros(self):
        api = self.como(self.admin)
        resp = api.patch(
            f"/api/usuarios/{self.ana.pk}/",
            {"first_name": "Ana Paula", "email": "ana.paula@teste.com", "papel": "admin"},
            format="json",
        )
        self.assertEqual(resp.status_code, 200, resp.data)
        self.ana.refresh_from_db()
        self.assertEqual((self.ana.first_name, self.ana.email, self.ana.papel), ("Ana Paula", "ana.paula@teste.com", "admin"))
        self.assertEqual(self.login("ana.paula@teste.com").status_code, 200)

    def test_email_repetido_e_papel_proprio_sao_recusados(self):
        api = self.como(self.admin)
        self.assertEqual(api.patch(f"/api/usuarios/{self.ana.pk}/", {"email": "BIA_eq@teste.com"}, format="json").status_code, 400)
        self.assertEqual(api.patch(f"/api/usuarios/{self.admin.pk}/", {"papel": "funcionario"}, format="json").status_code, 400)

    def test_so_o_admin_ve_presenca_e_bloqueio_dos_outros(self):
        self.assertIn("online", self.como(self.admin).get(f"/api/usuarios/{self.ana.pk}/").data)
        dados = self.como(self.bia).get(f"/api/usuarios/{self.ana.pk}/").data
        self.assertNotIn("online", dados)
        self.assertNotIn("bloqueado", dados)
        self.assertIn("online", self.como(self.ana).get(f"/api/usuarios/{self.ana.pk}/").data)

    # --- desativar e restaurar ---

    def test_desativar_tira_o_login_na_hora_e_restaurar_devolve(self):
        token = self.login().data["access"]
        api = APIClient()
        api.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")
        self.assertEqual(api.get("/api/usuarios/me/").status_code, 200)

        self.assertEqual(self.como(self.admin).delete(f"/api/usuarios/{self.ana.pk}/").status_code, 204)
        self.assertTrue(Usuario.objects.filter(pk=self.ana.pk, is_active=False).exists())
        self.assertEqual(api.get("/api/usuarios/me/").status_code, 401)
        self.assertEqual(self.login().status_code, 401)

        resp = self.como(self.admin).post(f"/api/usuarios/{self.ana.pk}/restaurar/")
        self.assertEqual(resp.status_code, 200)
        self.assertTrue(resp.data["is_active"])
        self.assertEqual(self.login().status_code, 200)

    def test_admin_nao_desativa_a_si_mesmo(self):
        self.assertEqual(self.como(self.admin).delete(f"/api/usuarios/{self.admin.pk}/").status_code, 400)
        self.admin.refresh_from_db()
        self.assertTrue(self.admin.is_active)

    # --- bloqueio por senha errada ---

    def test_cinco_erros_bloqueiam_ate_com_a_senha_certa(self):
        self.assertEqual(self.errar(4), [401] * 4)
        resp = self.login("ana_eq@teste.com", "errada")
        self.assertEqual(resp.status_code, 429)
        self.assertEqual(resp.data["minutos"], 15)
        self.assertEqual(self.login().status_code, 429)  # senha certa, mas bloqueada
        self.ana.refresh_from_db()
        self.assertTrue(self.ana.bloqueado)

    def test_bloqueio_libera_sozinho_e_o_tempo_dobra(self):
        self.errar(5)
        Usuario.objects.filter(pk=self.ana.pk).update(bloqueado_ate=timezone.now() - timedelta(seconds=1))
        self.assertEqual(self.errar(5)[-1], 429)
        self.ana.refresh_from_db()
        self.assertEqual(self.ana.bloqueios_seguidos, 2)
        self.assertGreater(self.ana.bloqueado_ate, timezone.now() + timedelta(minutes=29))

        Usuario.objects.filter(pk=self.ana.pk).update(bloqueado_ate=timezone.now() - timedelta(seconds=1))
        self.assertEqual(self.login().status_code, 200)
        self.ana.refresh_from_db()
        self.assertEqual((self.ana.falhas_login, self.ana.bloqueios_seguidos), (0, 0))

    def test_o_tempo_de_bloqueio_nao_passa_de_uma_hora(self):
        Usuario.objects.filter(pk=self.ana.pk).update(bloqueios_seguidos=5)
        resp = self.errar(5)
        self.assertEqual(resp[-1], 429)
        self.ana.refresh_from_db()
        self.assertLessEqual(self.ana.bloqueado_ate, timezone.now() + timedelta(minutes=60))

    def test_acerto_zera_a_contagem_de_erros(self):
        self.errar(4)
        self.assertEqual(self.login().status_code, 200)
        self.assertEqual(self.errar(4), [401] * 4)

    def test_admin_desbloqueia_na_hora(self):
        self.errar(5)
        resp = self.como(self.admin).post(f"/api/usuarios/{self.ana.pk}/desbloquear/")
        self.assertEqual(resp.status_code, 200)
        self.assertFalse(resp.data["bloqueado"])
        self.assertEqual(self.login().status_code, 200)

    def test_esqueci_a_senha_tambem_desbloqueia(self):
        from django.contrib.auth.tokens import default_token_generator
        from django.utils.encoding import force_bytes
        from django.utils.http import urlsafe_base64_encode

        self.errar(5)
        resp = APIClient().post(
            "/api/auth/senha/redefinir/",
            {
                "uid": urlsafe_base64_encode(force_bytes(self.ana.pk)),
                "token": default_token_generator.make_token(self.ana),
                "nova_senha": "outra-senha-forte-88",
            },
            format="json",
        )
        self.assertEqual(resp.status_code, 200, resp.data)
        self.assertEqual(self.login("ana_eq@teste.com", "outra-senha-forte-88").status_code, 200)

    def test_erro_em_email_inexistente_nao_quebra(self):
        self.assertEqual(self.errar(6, "ninguem@teste.com"), [401] * 6)

    # --- presença ---

    def test_usar_a_api_marca_a_pessoa_como_online(self):
        self.assertFalse(self.ana.online)
        api = APIClient()
        api.credentials(HTTP_AUTHORIZATION=f"Bearer {self.login().data['access']}")
        api.get("/api/usuarios/me/")
        self.ana.refresh_from_db()
        self.assertTrue(self.ana.online)
        Usuario.objects.filter(pk=self.ana.pk).update(ultimo_acesso=timezone.now() - timedelta(minutes=6))
        self.ana.refresh_from_db()
        self.assertFalse(self.ana.online)


class LoginRobustoTests(TestCase):
    def setUp(self):
        cache.clear()

    def test_corpo_que_nao_e_objeto_da_400_e_nao_500(self):
        resp = APIClient().post("/api/auth/login/", data="[]", content_type="application/json")
        self.assertEqual(resp.status_code, 400)

    def test_login_tem_limite_por_ip_e_o_excesso_nao_vai_para_a_auditoria(self):
        api = APIClient()
        # nos testes o limite do settings é folgado; aqui vale o real (20/min)
        with patch.dict(ScopedRateThrottle.THROTTLE_RATES, {"login": "20/min"}):
            for i in range(20):
                resp = api.post("/api/auth/login/", {"email": f"x{i}@teste.com", "password": "errada"}, format="json")
                self.assertEqual(resp.status_code, 401)
            resp = api.post("/api/auth/login/", {"email": "x21@teste.com", "password": "errada"}, format="json")
        self.assertEqual(resp.status_code, 429)
        self.assertIn("Muitas tentativas", resp.data["detail"])
        # e-mails que não existem: 1 registro por IP na janela, não 1 por tentativa
        self.assertEqual(RegistroAuditoria.objects.filter(acao="login_falhou").count(), 1)

    def test_falhas_de_email_desconhecido_viram_um_registro_por_janela(self):
        api = APIClient()
        for i in range(5):
            api.post("/api/auth/login/", {"email": f"fantasma{i}@teste.com", "password": "errada"}, format="json")
        falhas = RegistroAuditoria.objects.filter(acao="login_falhou")
        self.assertEqual(falhas.count(), 1)
        self.assertIn("fantasma0@teste.com", falhas.get().descricao)
        cache.clear()  # janela nova
        api.post("/api/auth/login/", {"email": "fantasma9@teste.com", "password": "errada"}, format="json")
        self.assertEqual(falhas.count(), 2)

    def test_falha_de_conta_que_existe_continua_sendo_registrada_toda_vez(self):
        Usuario.objects.create_user(username="real_aud", email="real_aud@teste.com", password="senha-segura-1")
        api = APIClient()
        for _ in range(3):
            api.post("/api/auth/login/", {"email": "real_aud@teste.com", "password": "errada"}, format="json")
        self.assertEqual(RegistroAuditoria.objects.filter(acao="login_falhou").count(), 3)

    def test_email_enorme_e_cortado_na_descricao(self):
        email = "a" * 300 + "@teste.com"
        APIClient().post("/api/auth/login/", {"email": email, "password": "errada"}, format="json")
        descricao = RegistroAuditoria.objects.get(acao="login_falhou").descricao
        self.assertNotIn("a" * 101, descricao)
        self.assertIn("a" * 100, descricao)


class CadastroLogDeErroTests(TestCase):
    def test_falha_ao_criar_conta_fica_no_log(self):
        from unittest import mock

        admin = Usuario.objects.create_user(
            username="adm_log", email="adm_log@teste.com", password="senha-segura-1", papel=Usuario.Papel.ADMIN
        )
        api = APIClient()
        api.force_authenticate(admin)
        dados = {"first_name": "Maria", "last_name": "Silva", "email": "maria_log@teste.com"}
        with mock.patch("usuarios.views.enviar_acesso", side_effect=OSError("smtp fora do ar")):
            with self.assertLogs("usuarios.views", level="ERROR") as log:
                resp = api.post("/api/usuarios/", dados, format="json")
        self.assertEqual(resp.status_code, 502)
        self.assertIn("smtp fora do ar", " ".join(log.output))
