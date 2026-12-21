from django.test import TestCase
from rest_framework.test import APIClient

from clientes.models import Cliente
from conteudos.models import Conteudo
from notificacoes.models import Notificacao
from usuarios.models import Usuario

from .models import ConteudoEdicao, FilaEdicaoTag


class FilaAnotacaoAvisoTests(TestCase):
    def test_admin_salva_anotacao_e_aviso(self):
        admin = Usuario.objects.create_user(
            username="admin_fila",
            email="admin_fila@teste.com",
            password="senha-teste-123",
            papel=Usuario.Papel.ADMIN,
        )
        api = APIClient()
        api.force_authenticate(admin)
        conteudo = Conteudo.objects.create(
            cliente=Cliente.objects.create(nome="Cliente Fila"), tema="Vídeo"
        )
        item = ConteudoEdicao.objects.create(conteudo=conteudo, tag_edicao=FilaEdicaoTag.primeira())

        resp = api.patch(
            f"/api/fila-edicao/{item.id}/",
            {"observacoes": "Usar trilha nova", "aviso": True},
            format="json",
        )

        self.assertEqual(resp.status_code, 200, resp.data)
        self.assertEqual(resp.data["observacoes"], "Usar trilha nova")
        self.assertTrue(resp.data["aviso"])


class FilaSoAdminMexeTests(TestCase):
    def setUp(self):
        self.admin = Usuario.objects.create_user(
            username="admin_fila_perm", email="admin_fila_perm@teste.com",
            password="senha-teste-123", papel=Usuario.Papel.ADMIN,
        )
        self.funcionario = Usuario.objects.create_user(
            username="func_fila_perm", email="func_fila_perm@teste.com", password="senha-teste-123"
        )
        self.conteudo = Conteudo.objects.create(
            cliente=Cliente.objects.create(nome="Cliente Fila Perm"), tema="Vídeo"
        )
        self.item = ConteudoEdicao.objects.create(conteudo=self.conteudo, tag_edicao=FilaEdicaoTag.primeira())
        self.tag = FilaEdicaoTag.primeira()
        self.api = APIClient()
        self.api.force_authenticate(self.funcionario)

    def test_funcionario_lista_a_fila_e_as_tags(self):
        self.assertEqual(self.api.get("/api/fila-edicao/").status_code, 200)
        self.assertEqual(self.api.get(f"/api/fila-edicao/{self.item.id}/").status_code, 200)
        self.assertEqual(self.api.get("/api/fila-edicao/tags/").status_code, 200)

    def test_funcionario_nao_edita_item(self):
        resp = self.api.patch(f"/api/fila-edicao/{self.item.id}/", {"observacoes": "x"}, format="json")
        self.assertEqual(resp.status_code, 403)
        self.item.refresh_from_db()
        self.assertEqual(self.item.observacoes, "")

    def test_funcionario_nao_cria_nem_apaga_item(self):
        outro = Conteudo.objects.create(cliente=self.conteudo.cliente, tema="Outro")
        resp = self.api.post(
            "/api/fila-edicao/", {"conteudo": outro.id, "tag_edicao": self.tag.id}, format="json"
        )
        self.assertEqual(resp.status_code, 403)
        self.assertEqual(self.api.delete(f"/api/fila-edicao/{self.item.id}/").status_code, 403)
        self.assertTrue(ConteudoEdicao.objects.filter(id=self.item.id).exists())

    def test_funcionario_nao_mexe_nas_tags(self):
        self.assertEqual(self.api.post("/api/fila-edicao/tags/", {"nome": "Nova"}, format="json").status_code, 403)
        self.assertEqual(
            self.api.patch(f"/api/fila-edicao/tags/{self.tag.id}/", {"nome": "Outra"}, format="json").status_code, 403
        )
        self.assertEqual(self.api.delete(f"/api/fila-edicao/tags/{self.tag.id}/").status_code, 403)

    def test_admin_continua_editando_o_item(self):
        self.api.force_authenticate(self.admin)
        resp = self.api.patch(f"/api/fila-edicao/{self.item.id}/", {"observacoes": "ok"}, format="json")
        self.assertEqual(resp.status_code, 200, resp.data)


class FilaLinkTests(TestCase):
    def setUp(self):
        admin = Usuario.objects.create_user(
            username="admin_fila_link", email="admin_fila_link@teste.com",
            password="senha-teste-123", papel=Usuario.Papel.ADMIN,
        )
        self.api = APIClient()
        self.api.force_authenticate(admin)
        conteudo = Conteudo.objects.create(
            cliente=Cliente.objects.create(nome="Cliente Fila Link"), tema="Vídeo"
        )
        self.item = ConteudoEdicao.objects.create(conteudo=conteudo, tag_edicao=FilaEdicaoTag.primeira())

    def _patch(self, dados):
        return self.api.patch(f"/api/fila-edicao/{self.item.id}/", dados, format="json")

    def test_item_novo_nasce_sem_link(self):
        self.assertEqual(self.item.link, "")

    def test_admin_salva_e_limpa_o_link(self):
        resp = self._patch({"link": "https://drive.google.com/file/d/abc/view"})
        self.assertEqual(resp.status_code, 200, resp.data)
        self.assertEqual(resp.data["link"], "https://drive.google.com/file/d/abc/view")
        resp = self._patch({"link": ""})
        self.assertEqual(resp.status_code, 200, resp.data)
        self.assertEqual(resp.data["link"], "")

    def test_link_invalido_e_recusado(self):
        for ruim in ["isso nao e link", "javascript:alert(1)"]:
            resp = self._patch({"link": ruim})
            self.assertEqual(resp.status_code, 400, ruim)
        self.item.refresh_from_db()
        self.assertEqual(self.item.link, "")


class FilaAvisaEditorTests(TestCase):
    def setUp(self):
        self.admin = Usuario.objects.create_user(
            username="admin_fila_aviso", email="admin_fila_aviso@teste.com",
            password="senha-teste-123", papel=Usuario.Papel.ADMIN,
        )
        self.editor = Usuario.objects.create_user(
            username="editor_aviso", email="editor_aviso@teste.com", password="senha-teste-123"
        )
        self.outro = Usuario.objects.create_user(
            username="outro_aviso", email="outro_aviso@teste.com", password="senha-teste-123"
        )
        self.api = APIClient()
        self.api.force_authenticate(self.admin)
        self.conteudo = Conteudo.objects.create(
            cliente=Cliente.objects.create(nome="Cliente Aviso"), tema="Feijoada"
        )
        self.item = ConteudoEdicao.objects.create(conteudo=self.conteudo, tag_edicao=FilaEdicaoTag.primeira())

    def _patch(self, dados):
        return self.api.patch(f"/api/fila-edicao/{self.item.id}/", dados, format="json")

    def test_editor_recebe_aviso_ao_ser_escolhido(self):
        resp = self._patch({"editor_responsavel": self.editor.id})
        self.assertEqual(resp.status_code, 200, resp.data)
        avisos = Notificacao.objects.filter(usuario=self.editor)
        self.assertEqual(avisos.count(), 1)
        aviso = avisos.get()
        self.assertEqual(aviso.tipo, Notificacao.Tipo.TAREFA)
        self.assertIn("Feijoada", aviso.texto)
        self.assertEqual(aviso.link, "/conteudos/fila-edicao")

    def test_salvar_de_novo_com_o_mesmo_editor_nao_repete_o_aviso(self):
        self._patch({"editor_responsavel": self.editor.id})
        self._patch({"editor_responsavel": self.editor.id, "observacoes": "mudou so a nota"})
        self.assertEqual(Notificacao.objects.filter(usuario=self.editor).count(), 1)

    def test_trocar_de_editor_avisa_o_novo(self):
        self._patch({"editor_responsavel": self.editor.id})
        self._patch({"editor_responsavel": self.outro.id})
        self.assertEqual(Notificacao.objects.filter(usuario=self.outro).count(), 1)
        self.assertEqual(Notificacao.objects.filter(usuario=self.editor).count(), 1)

    def test_admin_que_escolhe_a_si_mesmo_nao_recebe_aviso(self):
        self._patch({"editor_responsavel": self.admin.id})
        self.assertEqual(Notificacao.objects.filter(usuario=self.admin).count(), 0)

    def test_tirar_o_editor_nao_avisa_ninguem(self):
        self._patch({"editor_responsavel": self.editor.id})
        self._patch({"editor_responsavel": None})
        self.assertEqual(Notificacao.objects.filter(usuario=self.editor).count(), 1)

    def test_criar_item_ja_com_editor_avisa(self):
        outro_conteudo = Conteudo.objects.create(cliente=self.conteudo.cliente, tema="Sobremesa")
        resp = self.api.post(
            "/api/fila-edicao/",
            {"conteudo": outro_conteudo.id, "tag_edicao": FilaEdicaoTag.primeira().id, "editor_responsavel": self.editor.id},
            format="json",
        )
        self.assertEqual(resp.status_code, 201, resp.data)
        self.assertEqual(Notificacao.objects.filter(usuario=self.editor, texto__contains="Sobremesa").count(), 1)


class FilaFiltroProntoTests(TestCase):
    def setUp(self):
        admin = Usuario.objects.create_user(
            username="admin_fila_pronto", email="admin_fila_pronto@teste.com",
            password="senha-teste-123", papel=Usuario.Papel.ADMIN,
        )
        self.api = APIClient()
        self.api.force_authenticate(admin)
        cliente = Cliente.objects.create(nome="Cliente Pronto")
        FilaEdicaoTag.garantir_padrao()
        self.em_andamento = ConteudoEdicao.objects.create(
            conteudo=Conteudo.objects.create(cliente=cliente, tema="Em andamento"),
            tag_edicao=FilaEdicaoTag.primeira(),
        )
        self.pronto = ConteudoEdicao.objects.create(
            conteudo=Conteudo.objects.create(cliente=cliente, tema="Finalizado"),
            tag_edicao=FilaEdicaoTag.objects.get(nome=FilaEdicaoTag.NOME_FINAL),
        )

    def _ids(self, query=""):
        resp = self.api.get(f"/api/fila-edicao/{query}")
        self.assertEqual(resp.status_code, 200, resp.data)
        return {i["id"] for i in resp.data["results"]}

    def test_sem_parametro_traz_tudo(self):
        self.assertEqual(self._ids(), {self.em_andamento.id, self.pronto.id})

    def test_pronto_false_esconde_os_finalizados(self):
        self.assertEqual(self._ids("?pronto=false"), {self.em_andamento.id})

    def test_pronto_true_lista_so_o_historico(self):
        self.assertEqual(self._ids("?pronto=true"), {self.pronto.id})


class ProntoEmELimpezaTests(TestCase):
    def setUp(self):
        self.admin = Usuario.objects.create_user(
            username="admin_pronto", email="admin_pronto@teste.com", password="senha-teste-123", papel=Usuario.Papel.ADMIN
        )
        FilaEdicaoTag.garantir_padrao()
        self.pronto = FilaEdicaoTag.objects.get(nome=FilaEdicaoTag.NOME_FINAL)
        self.cliente = Cliente.objects.create(nome="Cliente Pronto")

    def _item(self, tema, tag):
        conteudo = Conteudo.objects.create(cliente=self.cliente, tema=tema)
        return ConteudoEdicao.objects.create(conteudo=conteudo, tag_edicao=tag)

    def test_pronto_em_marca_ao_entrar_e_limpa_ao_sair(self):
        api = APIClient(HTTP_HOST="localhost")
        api.force_authenticate(self.admin)
        item = self._item("V", FilaEdicaoTag.primeira())
        self.assertIsNone(item.pronto_em)

        api.patch(f"/api/fila-edicao/{item.id}/", {"tag_edicao": self.pronto.id}, format="json")
        item.refresh_from_db()
        marcado = item.pronto_em
        self.assertIsNotNone(marcado)

        # editar a anotação não reinicia a contagem
        api.patch(f"/api/fila-edicao/{item.id}/", {"observacoes": "x"}, format="json")
        item.refresh_from_db()
        self.assertEqual(item.pronto_em, marcado)

        api.patch(f"/api/fila-edicao/{item.id}/", {"tag_edicao": FilaEdicaoTag.primeira().id}, format="json")
        item.refresh_from_db()
        self.assertIsNone(item.pronto_em)

    def test_limpar_fila_so_tira_pronto_antigo_e_mantem_conteudo(self):
        from datetime import timedelta
        from io import StringIO

        from django.core.management import call_command
        from django.utils import timezone

        antigo = self._item("Antigo", self.pronto)
        recente = self._item("Recente", self.pronto)
        andamento = self._item("Andamento", FilaEdicaoTag.primeira())
        ConteudoEdicao.objects.filter(pk=antigo.pk).update(pronto_em=timezone.now() - timedelta(days=61))
        ConteudoEdicao.objects.filter(pk=recente.pk).update(pronto_em=timezone.now() - timedelta(days=59))

        call_command("limpar_fila_edicao", stdout=StringIO())

        self.assertEqual(set(ConteudoEdicao.objects.values_list("id", flat=True)), {recente.id, andamento.id})
        self.assertTrue(Conteudo.objects.filter(id=antigo.conteudo_id).exists())


class ProntoEmNaApiTests(TestCase):
    """O Desempenho conta vídeos entregues no mês pelo `pronto_em`, então a API precisa devolvê-lo (somente leitura)."""

    def setUp(self):
        self.admin = Usuario.objects.create_user(
            username="admin_pronto_api", email="admin_pronto_api@teste.com", password="senha-teste-123", papel=Usuario.Papel.ADMIN
        )
        FilaEdicaoTag.garantir_padrao()
        self.pronto = FilaEdicaoTag.objects.get(nome=FilaEdicaoTag.NOME_FINAL)
        cliente = Cliente.objects.create(nome="Cliente Pronto API")
        self.conteudo = Conteudo.objects.create(cliente=cliente, tema="V")
        self.api = APIClient(HTTP_HOST="localhost")
        self.api.force_authenticate(self.admin)

    def test_api_devolve_pronto_em_quando_pronto_e_nulo_quando_nao(self):
        item = ConteudoEdicao.objects.create(conteudo=self.conteudo, tag_edicao=FilaEdicaoTag.primeira())
        self.assertIsNone(self.api.get(f"/api/fila-edicao/{item.id}/").json()["pronto_em"])

        self.api.patch(f"/api/fila-edicao/{item.id}/", {"tag_edicao": self.pronto.id}, format="json")
        self.assertIsNotNone(self.api.get(f"/api/fila-edicao/{item.id}/").json()["pronto_em"])

    def test_pronto_em_nao_pode_ser_alterado_pela_api(self):
        item = ConteudoEdicao.objects.create(conteudo=self.conteudo, tag_edicao=self.pronto)
        antes = item.pronto_em
        self.api.patch(f"/api/fila-edicao/{item.id}/", {"pronto_em": "2020-01-01T00:00:00Z"}, format="json")
        item.refresh_from_db()
        self.assertEqual(item.pronto_em, antes)

    def test_api_devolve_o_cliente_do_item(self):
        item = ConteudoEdicao.objects.create(conteudo=self.conteudo, tag_edicao=self.pronto)
        self.assertEqual(self.api.get(f"/api/fila-edicao/{item.id}/").json()["cliente"], self.conteudo.cliente_id)
