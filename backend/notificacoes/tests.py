from datetime import timedelta
from io import StringIO

from django.core.management import call_command
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from auditoria.models import RegistroAuditoria
from captacao.models import CaptacaoSessao
from clientes.models import Cliente
from conteudos.models import Conteudo
from notificacoes.models import Notificacao, Tarefa
from usuarios.models import Usuario


class NotificacoesBase(TestCase):
    def setUp(self):
        self.admin = Usuario.objects.create_user(
            username="admin_not", email="admin_not@teste.com", password="senha-teste-123", papel="admin"
        )
        self.outro_admin = Usuario.objects.create_user(
            username="admin2_not", email="admin2_not@teste.com", password="senha-teste-123", papel="admin"
        )
        self.ana = Usuario.objects.create_user(username="ana_not", email="ana_not@teste.com", password="senha-teste-123")
        self.bia = Usuario.objects.create_user(username="bia_not", email="bia_not@teste.com", password="senha-teste-123")
        self.cliente = Cliente.objects.create(nome="Diegos")

    def api(self, usuario):
        api = APIClient()
        api.force_authenticate(usuario)
        return api


class TarefaTests(NotificacoesBase):
    def criar(self, **extra):
        dados = {"titulo": "Editar o vídeo", "responsavel": self.ana.id, **extra}
        return self.api(self.admin).post("/api/tarefas/", dados, format="json")

    def test_admin_cria_e_o_responsavel_recebe_notificacao(self):
        resp = self.criar(prazo="2026-10-30", cliente=self.cliente.id)
        self.assertEqual(resp.status_code, 201, resp.data)
        self.assertEqual(resp.data["criado_por"], self.admin.id)
        self.assertFalse(resp.data["concluida"])
        n = Notificacao.objects.get(usuario=self.ana)
        self.assertEqual(n.tipo, "tarefa")
        self.assertIn("Editar o vídeo", n.texto)

    def test_funcionario_nao_cria_edita_nem_apaga(self):
        api = self.api(self.ana)
        self.assertEqual(api.post("/api/tarefas/", {"titulo": "x", "responsavel": self.ana.id}, format="json").status_code, 403)
        tarefa_id = self.criar().data["id"]
        self.assertEqual(api.patch(f"/api/tarefas/{tarefa_id}/", {"titulo": "y"}, format="json").status_code, 403)
        self.assertEqual(api.delete(f"/api/tarefas/{tarefa_id}/").status_code, 403)

    def test_funcionario_so_ve_as_suas(self):
        self.criar()
        Tarefa.objects.create(titulo="Da Bia", responsavel=self.bia, criado_por=self.admin)
        self.assertEqual(self.api(self.ana).get("/api/tarefas/").data["count"], 1)
        self.assertEqual(self.api(self.admin).get("/api/tarefas/").data["count"], 2)
        self.assertEqual(self.api(self.admin).get("/api/tarefas/", {"responsavel": self.bia.id}).data["count"], 1)

    def test_responsavel_conclui_e_outro_funcionario_nao(self):
        tarefa_id = self.criar().data["id"]
        self.assertEqual(self.api(self.bia).post(f"/api/tarefas/{tarefa_id}/concluir/").status_code, 404)
        resp = self.api(self.ana).post(f"/api/tarefas/{tarefa_id}/concluir/")
        self.assertEqual(resp.status_code, 200)
        self.assertTrue(resp.data["concluida"])
        self.assertIsNotNone(resp.data["concluida_em"])
        self.assertEqual(self.api(self.admin).get("/api/tarefas/", {"concluida": "false"}).data["count"], 0)

    def test_admin_tambem_conclui(self):
        tarefa_id = self.criar().data["id"]
        self.assertTrue(self.api(self.admin).post(f"/api/tarefas/{tarefa_id}/concluir/").data["concluida"])

    def test_responsavel_reabre_e_outro_funcionario_nao(self):
        tarefa_id = self.criar().data["id"]
        self.api(self.ana).post(f"/api/tarefas/{tarefa_id}/concluir/")
        self.assertEqual(self.api(self.bia).post(f"/api/tarefas/{tarefa_id}/reabrir/").status_code, 404)
        resp = self.api(self.ana).post(f"/api/tarefas/{tarefa_id}/reabrir/")
        self.assertEqual(resp.status_code, 200, resp.data)
        self.assertFalse(resp.data["concluida"])
        self.assertIsNone(resp.data["concluida_em"])
        self.assertEqual(self.api(self.admin).get("/api/tarefas/", {"concluida": "false"}).data["count"], 1)

    def test_admin_tambem_reabre_e_reabrir_pendente_nao_muda_nada(self):
        tarefa_id = self.criar().data["id"]
        self.api(self.ana).post(f"/api/tarefas/{tarefa_id}/concluir/")
        self.assertFalse(self.api(self.admin).post(f"/api/tarefas/{tarefa_id}/reabrir/").data["concluida"])
        resp = self.api(self.admin).post(f"/api/tarefas/{tarefa_id}/reabrir/")
        self.assertEqual(resp.status_code, 200)
        self.assertFalse(resp.data["concluida"])

    def test_criar_e_apagar_tarefa_vao_para_a_auditoria(self):
        tarefa_id = self.criar().data["id"]
        criou = RegistroAuditoria.objects.get(tipo="tarefa", acao="criou")
        self.assertEqual(criou.usuario, self.admin)
        self.assertEqual(criou.objeto_id, tarefa_id)
        self.assertIn("Editar o vídeo", criou.descricao)
        self.api(self.admin).delete(f"/api/tarefas/{tarefa_id}/")
        apagou = RegistroAuditoria.objects.get(tipo="tarefa", acao="apagou")
        self.assertEqual(apagou.objeto_id, tarefa_id)
        self.assertIn("Editar o vídeo", apagou.descricao)

    def test_trocar_responsavel_avisa_o_novo(self):
        tarefa_id = self.criar().data["id"]
        self.api(self.admin).patch(f"/api/tarefas/{tarefa_id}/", {"responsavel": self.bia.id}, format="json")
        self.assertEqual(Notificacao.objects.filter(usuario=self.bia, tipo="tarefa").count(), 1)
        self.api(self.admin).patch(f"/api/tarefas/{tarefa_id}/", {"titulo": "Novo título"}, format="json")
        self.assertEqual(Notificacao.objects.filter(usuario=self.bia).count(), 1)

    def test_tarefa_para_si_mesmo_nao_gera_aviso(self):
        self.api(self.admin).post("/api/tarefas/", {"titulo": "Minha", "responsavel": self.admin.id}, format="json")
        self.assertEqual(Notificacao.objects.count(), 0)


class NotificacaoApiTests(NotificacoesBase):
    def test_so_as_do_usuario_logado_e_filtro_lida(self):
        Notificacao.objects.create(usuario=self.ana, tipo="aviso", texto="a")
        Notificacao.objects.create(usuario=self.ana, tipo="aviso", texto="b", lida=True, lida_em=timezone.now())
        Notificacao.objects.create(usuario=self.bia, tipo="aviso", texto="da bia")
        api = self.api(self.ana)
        self.assertEqual(api.get("/api/notificacoes/").data["count"], 2)
        self.assertEqual([n["texto"] for n in api.get("/api/notificacoes/", {"lida": "false"}).data["results"]], ["a"])
        self.assertEqual([n["texto"] for n in api.get("/api/notificacoes/", {"lida": "true"}).data["results"]], ["b"])

    def test_marcar_lida_e_marcar_todas(self):
        n1 = Notificacao.objects.create(usuario=self.ana, tipo="aviso", texto="a")
        Notificacao.objects.create(usuario=self.ana, tipo="aviso", texto="b")
        da_bia = Notificacao.objects.create(usuario=self.bia, tipo="aviso", texto="c")
        api = self.api(self.ana)

        resp = api.post(f"/api/notificacoes/{n1.id}/marcar-lida/")
        self.assertEqual(resp.status_code, 200)
        self.assertTrue(resp.data["lida"])
        self.assertIsNotNone(resp.data["lida_em"])
        self.assertEqual(api.post(f"/api/notificacoes/{da_bia.id}/marcar-lida/").status_code, 404)

        self.assertEqual(api.post("/api/notificacoes/marcar-todas-lidas/").data, {"marcadas": 1})
        self.assertEqual(api.get("/api/notificacoes/", {"lida": "false"}).data["count"], 0)
        da_bia.refresh_from_db()
        self.assertFalse(da_bia.lida)

    def test_nao_cria_nem_apaga_pela_api(self):
        n = Notificacao.objects.create(usuario=self.ana, tipo="aviso", texto="a")
        api = self.api(self.ana)
        self.assertEqual(api.post("/api/notificacoes/", {"texto": "x"}, format="json").status_code, 405)
        self.assertEqual(api.delete(f"/api/notificacoes/{n.id}/").status_code, 405)


class NotificacoesAutomaticasTests(NotificacoesBase):
    def test_captacao_aprovada_avisa_o_responsavel(self):
        sessao = CaptacaoSessao.objects.create(cliente=self.cliente, responsavel=self.ana, data_captacao="2026-10-05")
        self.api(self.admin).post(f"/api/captacao/{sessao.id}/aprovar/")
        n = Notificacao.objects.get(usuario=self.ana)
        self.assertEqual(n.tipo, "captacao_aprovada")
        self.assertIn("05/10/2026", n.texto)

    def test_cliente_excluido_avisa_os_outros_admins(self):
        self.api(self.admin).delete(f"/api/clientes/{self.cliente.id}/")
        self.assertEqual(list(Notificacao.objects.values_list("usuario", "tipo")), [(self.outro_admin.id, "cliente_excluido")])

    def test_contrato_criado_alterado_e_apagado_avisa_os_outros_admins(self):
        api = self.api(self.admin)
        resp = api.post("/api/clientes/contratos/", {"cliente": self.cliente.id, "valor": "100.00"}, format="json")
        api.patch(f"/api/clientes/contratos/{resp.data['id']}/", {"valor": "200.00"}, format="json")
        api.delete(f"/api/clientes/contratos/{resp.data['id']}/")
        textos = [n.texto for n in Notificacao.objects.filter(usuario=self.outro_admin, tipo="contrato").order_by("id")]
        self.assertEqual(len(textos), 3)
        self.assertIn("criou o contrato", textos[0])
        self.assertIn("alterou o contrato", textos[1])
        self.assertIn("apagou o contrato", textos[2])
        self.assertFalse(Notificacao.objects.filter(usuario=self.admin).exists())


class ComandosTests(NotificacoesBase):
    def conteudo(self, dias_atras, status="rascunho", cliente=None):
        return Conteudo.objects.create(
            cliente=cliente or self.cliente,
            tema="Vídeo",
            status=status,
            data_publicacao=timezone.localdate() - timedelta(days=dias_atras),
        )

    def test_resumo_de_atrasos_um_por_admin_sem_acumular(self):
        self.conteudo(2)
        self.conteudo(1, "em_aprovacao")
        self.conteudo(3, "aprovado")  # aprovado não é atraso
        self.conteudo(3, "programado")  # programado também não
        self.conteudo(-2)  # futuro
        excluido = Cliente.objects.create(nome="Na lixeira", excluido_em=timezone.now())
        self.conteudo(5, cliente=excluido)  # cliente excluído não conta

        call_command("gerar_notificacoes_atrasos", stdout=StringIO())
        call_command("gerar_notificacoes_atrasos", stdout=StringIO())

        for admin in (self.admin, self.outro_admin):
            avisos = Notificacao.objects.filter(usuario=admin, tipo="conteudo_atrasado")
            self.assertEqual([a.texto for a in avisos], ["2 conteúdos atrasados"])
            self.assertEqual(avisos[0].link, "/conteudos?view=agendamentos")
        self.assertFalse(Notificacao.objects.filter(usuario=self.ana).exists())

    def test_aviso_de_atraso_acompanha_o_conteudo(self):
        primeiro = self.conteudo(2)
        segundo = self.conteudo(1)
        call_command("gerar_notificacoes_atrasos", stdout=StringIO())
        avisos = Notificacao.objects.filter(tipo="conteudo_atrasado")
        avisos.filter(usuario=self.outro_admin).update(lida=True, lida_em=timezone.now())  # lido também acompanha

        primeiro.status = Conteudo.Status.PROGRAMADO
        primeiro.save()
        self.assertEqual({a.texto for a in avisos.all()}, {"1 conteúdo atrasado"})
        self.assertEqual(avisos.count(), 2)

        segundo.delete()
        self.assertFalse(avisos.exists())

    def test_conteudo_novo_atrasado_nao_cria_aviso_fora_da_rotina(self):
        self.conteudo(2)
        self.assertFalse(Notificacao.objects.filter(tipo="conteudo_atrasado").exists())

    def test_rotina_sem_atrasos_apaga_aviso_antigo(self):
        Notificacao.objects.create(usuario=self.admin, tipo="conteudo_atrasado", texto="3 conteúdos atrasados")
        call_command("gerar_notificacoes_atrasos", stdout=StringIO())
        self.assertFalse(Notificacao.objects.filter(tipo="conteudo_atrasado").exists())

    def test_sem_atrasos_nao_cria_nada(self):
        call_command("gerar_notificacoes_atrasos", stdout=StringIO())
        self.assertEqual(Notificacao.objects.count(), 0)

    def test_limpar_notificacoes_lidas_14_dias_e_nao_lidas_30_dias(self):
        agora = timezone.now()
        velha = Notificacao.objects.create(usuario=self.ana, texto="velha", lida=True, lida_em=agora - timedelta(days=15))
        recente = Notificacao.objects.create(usuario=self.ana, texto="recente", lida=True, lida_em=agora - timedelta(days=5))
        nao_lida_velha = Notificacao.objects.create(usuario=self.ana, texto="não lida velha")
        Notificacao.objects.filter(pk=nao_lida_velha.pk).update(criada_em=agora - timedelta(days=31))
        nao_lida_nova = Notificacao.objects.create(usuario=self.ana, texto="não lida nova")
        Notificacao.objects.filter(pk=nao_lida_nova.pk).update(criada_em=agora - timedelta(days=20))
        call_command("limpar_notificacoes", stdout=StringIO())
        self.assertFalse(Notificacao.objects.filter(pk=velha.pk).exists())
        self.assertTrue(Notificacao.objects.filter(pk=recente.pk).exists())
        self.assertFalse(Notificacao.objects.filter(pk=nao_lida_velha.pk).exists())
        self.assertTrue(Notificacao.objects.filter(pk=nao_lida_nova.pk).exists())


class ReabrirTarefaTests(NotificacoesBase):
    def criar(self):
        return Tarefa.objects.create(titulo="Revisar", responsavel=self.ana, criado_por=self.admin)

    def test_responsavel_conclui_e_reabre(self):
        t = self.criar()
        api = self.api(self.ana)
        self.assertTrue(api.post(f"/api/tarefas/{t.id}/concluir/").data["concluida"])
        resp = api.post(f"/api/tarefas/{t.id}/reabrir/")
        self.assertEqual(resp.status_code, 200)
        self.assertFalse(resp.data["concluida"])
        self.assertIsNone(resp.data["concluida_em"])

    def test_outro_funcionario_nao_reabre(self):
        t = self.criar()
        self.assertEqual(self.api(self.bia).post(f"/api/tarefas/{t.id}/reabrir/").status_code, 404)

    def test_tarefa_aparece_na_auditoria(self):
        from auditoria.models import RegistroAuditoria

        api = self.api(self.admin)
        t = api.post("/api/tarefas/", {"titulo": "Nova", "responsavel": self.ana.id}, format="json")
        self.assertEqual(t.status_code, 201, t.data)
        api.post(f"/api/tarefas/{t.data['id']}/concluir/")
        api.post(f"/api/tarefas/{t.data['id']}/reabrir/")
        api.delete(f"/api/tarefas/{t.data['id']}/")
        descricoes = list(RegistroAuditoria.objects.filter(tipo="tarefa").values_list("descricao", flat=True))
        self.assertEqual(len(descricoes), 4, descricoes)
        self.assertTrue(any(d.startswith("concluiu") for d in descricoes))
        self.assertTrue(any(d.startswith("reabriu") for d in descricoes))
