from unittest import mock

from django.core.management import call_command
from django.test import TestCase

from usuarios.models import Usuario


class CriarAdminTests(TestCase):
    def test_cria_admin_com_senha_pedida_no_terminal(self):
        with mock.patch("getpass.getpass", return_value="Senha-forte-9981"):
            call_command("criar_admin", email="novo@teste.com", nome="Novo")
        u = Usuario.objects.get(email="novo@teste.com")
        self.assertTrue(u.is_admin)
        self.assertTrue(u.check_password("Senha-forte-9981"))


class ContaProprioAdminTests(TestCase):
    def setUp(self):
        from rest_framework.test import APIClient

        self.admin = Usuario.objects.create_user(username="a@teste.com", email="a@teste.com", password="Senha-forte-9981", papel="admin")
        self.func = Usuario.objects.create_user(username="f@teste.com", email="f@teste.com", password="Senha-forte-9981")
        Usuario.objects.create_user(username="b@teste.com", email="b@teste.com", password="Senha-forte-9981")
        self.api = APIClient()
        self.api.force_authenticate(self.admin)

    def test_temporaria_obriga_troca_no_primeiro_acesso(self):
        with mock.patch("getpass.getpass", return_value="Senha-forte-9981"):
            call_command("criar_admin", email="cli@teste.com", temporaria=True)
        self.assertTrue(Usuario.objects.get(email="cli@teste.com").deve_trocar_senha)

    def test_admin_troca_o_proprio_email(self):
        r = self.api.post("/api/usuarios/alterar-email/", {"senha_atual": "Senha-forte-9981", "novo_email": "novo@teste.com"}, format="json")
        self.assertEqual(r.status_code, 200)
        self.admin.refresh_from_db()
        self.assertEqual(self.admin.email, "novo@teste.com")
        self.assertEqual(self.admin.username, "novo@teste.com")

    def test_recusa_senha_errada_e_email_ja_usado(self):
        r = self.api.post("/api/usuarios/alterar-email/", {"senha_atual": "errada", "novo_email": "x@teste.com"}, format="json")
        self.assertEqual(r.status_code, 400)
        r = self.api.post("/api/usuarios/alterar-email/", {"senha_atual": "Senha-forte-9981", "novo_email": "B@teste.com"}, format="json")
        self.assertEqual(r.status_code, 400)

    def test_funcionario_nao_usa(self):
        from rest_framework.test import APIClient

        c = APIClient()
        c.force_authenticate(self.func)
        r = c.post("/api/usuarios/alterar-email/", {"senha_atual": "Senha-forte-9981", "novo_email": "z@teste.com"}, format="json")
        self.assertEqual(r.status_code, 403)
