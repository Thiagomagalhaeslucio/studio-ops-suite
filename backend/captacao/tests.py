import datetime

from django.test import TestCase
from rest_framework.test import APIClient

from clientes.models import Cliente
from conteudos.models import Conteudo
from fila_edicao.models import ConteudoEdicao
from usuarios.models import Usuario

from .models import CaptacaoCriterio, CaptacaoItem, CaptacaoItemCheck, CaptacaoSessao


class AprovarCaptacaoTests(TestCase):
    def setUp(self):
        self.admin = Usuario.objects.create_user(
            username="admin_teste", email="admin_teste@teste.com", password="senha-teste-123", papel=Usuario.Papel.ADMIN
        )
        self.funcionario = Usuario.objects.create_user(
            username="func_teste", email="func_teste@teste.com", password="senha-teste-123"
        )
        self.cliente = Cliente.objects.create(nome="Pizzaria Teste")
        self.sessao = CaptacaoSessao.objects.create(
            cliente=self.cliente, responsavel=self.funcionario, data_captacao=datetime.date(2026, 10, 10)
        )
        CaptacaoItem.objects.create(sessao=self.sessao, tema_video="Calabresa", ordem=0)
        CaptacaoItem.objects.create(sessao=self.sessao, tema_video="Bastidores", ordem=1)
        self.api = APIClient()
        self.url = f"/api/captacao/{self.sessao.id}/aprovar/"

    def test_nova_captacao_comeca_aguardando_aprovacao(self):
        self.assertEqual(self.sessao.status, CaptacaoSessao.Status.AGUARDANDO_APROVACAO)

    def test_admin_aprova_e_temas_entram_na_fila(self):
        self.api.force_authenticate(self.admin)
        resp = self.api.post(self.url)

        self.assertEqual(resp.status_code, 200, resp.data)
        self.assertEqual(resp.data["status"], "aprovada")
        conteudos = Conteudo.objects.filter(cliente=self.cliente).order_by("tema")
        self.assertEqual([c.tema for c in conteudos], ["Bastidores", "Calabresa"])
        self.assertEqual(ConteudoEdicao.objects.filter(conteudo__cliente=self.cliente).count(), 2)
        self.assertFalse(self.sessao.itens.filter(conteudo__isnull=True).exists())
        tags = set(ConteudoEdicao.objects.values_list("tag_edicao__nome", flat=True))
        self.assertEqual(tags, {"Gravado mas não editado..."})

    def test_nao_aprova_duas_vezes(self):
        self.api.force_authenticate(self.admin)
        self.api.post(self.url)
        resp = self.api.post(self.url)

        self.assertEqual(resp.status_code, 400)
        self.assertEqual(Conteudo.objects.filter(cliente=self.cliente).count(), 2)

    def test_funcionario_nao_pode_aprovar(self):
        self.api.force_authenticate(self.funcionario)
        resp = self.api.post(self.url)

        self.assertEqual(resp.status_code, 403)
        self.assertFalse(Conteudo.objects.exists())

    def test_status_nao_muda_pelo_patch(self):
        self.api.force_authenticate(self.funcionario)
        self.api.patch(f"/api/captacao/{self.sessao.id}/", {"status": "aprovada"}, format="json")

        self.sessao.refresh_from_db()
        self.assertEqual(self.sessao.status, CaptacaoSessao.Status.AGUARDANDO_APROVACAO)


class FormatoItemCaptacaoTests(TestCase):
    def setUp(self):
        self.admin = Usuario.objects.create_user(
            username="admin_fmt", email="admin_fmt@teste.com", password="senha-teste-123", papel=Usuario.Papel.ADMIN
        )
        self.cliente = Cliente.objects.create(nome="Hamburgueria Teste")
        self.sessao = CaptacaoSessao.objects.create(
            cliente=self.cliente, responsavel=self.admin, data_captacao=datetime.date(2026, 11, 20)
        )
        self.api = APIClient()
        self.api.force_authenticate(self.admin)

    def test_item_sem_formato_e_video(self):
        item = CaptacaoItem.objects.create(sessao=self.sessao, tema_video="Smash")
        self.assertEqual(item.formato, CaptacaoItem.Formato.VIDEO)

    def test_salva_e_devolve_o_formato(self):
        resp = self.api.post(
            "/api/captacao/itens/",
            {"sessao": self.sessao.id, "tema_video": "Fachada", "formato": "foto"},
            format="json",
        )
        self.assertEqual(resp.status_code, 201, resp.data)
        self.assertEqual(resp.data["formato"], "foto")

        resp = self.api.patch(f"/api/captacao/itens/{resp.data['id']}/", {"formato": "video"}, format="json")
        self.assertEqual(resp.data["formato"], "video")

        sessao = self.api.get(f"/api/captacao/{self.sessao.id}/").data
        self.assertEqual(sessao["itens"][0]["formato"], "video")

    def test_recusa_formato_invalido(self):
        resp = self.api.post(
            "/api/captacao/itens/",
            {"sessao": self.sessao.id, "tema_video": "Cardápio", "formato": "audio"},
            format="json",
        )
        self.assertEqual(resp.status_code, 400)
        self.assertIn("formato", resp.data)

    def test_aprovar_foto_vira_conteudo_mas_nao_entra_na_fila(self):
        foto = CaptacaoItem.objects.create(sessao=self.sessao, tema_video="Fachada", formato="foto", ordem=0)
        video = CaptacaoItem.objects.create(sessao=self.sessao, tema_video="Smash", formato="video", ordem=1)

        resp = self.api.post(f"/api/captacao/{self.sessao.id}/aprovar/")

        self.assertEqual(resp.status_code, 200, resp.data)
        foto.refresh_from_db()
        video.refresh_from_db()
        self.assertIsNotNone(foto.conteudo)
        self.assertIsNotNone(video.conteudo)
        self.assertFalse(ConteudoEdicao.objects.filter(conteudo=foto.conteudo).exists())
        self.assertTrue(ConteudoEdicao.objects.filter(conteudo=video.conteudo).exists())


class CriteriosEChecksTests(TestCase):
    def setUp(self):
        self.admin = Usuario.objects.create_user(
            username="admin_crit",
            email="admin_crit@teste.com",
            password="senha-segura",
            papel=Usuario.Papel.ADMIN,
        )
        self.funcionario = Usuario.objects.create_user(
            username="func_crit",
            email="func_crit@teste.com",
            password="senha-segura",
        )
        self.api = APIClient()
        self.sessao = CaptacaoSessao.objects.create(
            cliente=Cliente.objects.create(nome="Cliente Checks"),
            data_captacao=datetime.date(2026, 10, 10),
        )

    def test_comeca_com_os_5_criterios(self):
        self.api.force_authenticate(self.funcionario)
        resp = self.api.get("/api/captacao/criterios/")

        self.assertEqual(resp.status_code, 200)
        self.assertEqual([criterio["nome"] for criterio in resp.data][:2], ["Foto de Capa", "Foto X-Menu"])
        self.assertEqual(len(resp.data), 5)

    def test_so_admin_edita_criterios(self):
        self.api.force_authenticate(self.funcionario)
        resp = self.api.post("/api/captacao/criterios/", {"nome": "Fachada"}, format="json")
        self.assertEqual(resp.status_code, 403)

        self.api.force_authenticate(self.admin)
        resp = self.api.post(
            "/api/captacao/criterios/",
            {"nome": "Fachada", "ordem": 6},
            format="json",
        )
        self.assertEqual(resp.status_code, 201, resp.data)
        resp = self.api.patch(
            f"/api/captacao/criterios/{resp.data['id']}/",
            {"nome": "Fachada da loja"},
            format="json",
        )
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["nome"], "Fachada da loja")

    def test_salva_e_atualiza_checks_do_item(self):
        capa, cozinha = CaptacaoCriterio.objects.all()[:2]
        self.api.force_authenticate(self.funcionario)
        resp = self.api.post(
            "/api/captacao/itens/",
            {
                "sessao": self.sessao.id,
                "tema_video": "Calabresa",
                "ordem": 0,
                "checks": [
                    {"criterio": capa.id, "estado": "concluido"},
                    {"criterio": cozinha.id, "estado": "nao_aplicavel"},
                ],
            },
            format="json",
        )
        self.assertEqual(resp.status_code, 201, resp.data)
        self.assertEqual(len(resp.data["checks"]), 2)

        resp = self.api.patch(
            f"/api/captacao/itens/{resp.data['id']}/",
            {"checks": [{"criterio": capa.id, "estado": "pendente"}]},
            format="json",
        )
        self.assertEqual(resp.status_code, 200, resp.data)
        estados = {check["criterio"]: check["estado"] for check in resp.data["checks"]}
        self.assertEqual(estados, {capa.id: "pendente", cozinha.id: "nao_aplicavel"})

        resp = self.api.get(f"/api/captacao/{self.sessao.id}/")
        self.assertEqual(len(resp.data["itens"][0]["checks"]), 2)

    def test_remover_criterio_usado_so_desativa(self):
        criterio = CaptacaoCriterio.objects.first()
        item = CaptacaoItem.objects.create(sessao=self.sessao, tema_video="X")
        CaptacaoItemCheck.objects.create(item=item, criterio=criterio, estado="concluido")
        self.api.force_authenticate(self.admin)

        resp = self.api.delete(f"/api/captacao/criterios/{criterio.id}/")

        self.assertEqual(resp.status_code, 204)
        criterio.refresh_from_db()
        self.assertFalse(criterio.ativo)

    def test_renomear_criterio_nao_muda_o_historico(self):
        criterio = CaptacaoCriterio.objects.first()
        nome_antigo = criterio.nome
        self.api.force_authenticate(self.admin)
        resp = self.api.post(
            "/api/captacao/itens/",
            {
                "sessao": self.sessao.id,
                "tema_video": "Calabresa",
                "checks": [{"criterio": criterio.id, "estado": "concluido"}],
            },
            format="json",
        )
        item_id = resp.data["id"]

        self.api.patch(f"/api/captacao/criterios/{criterio.id}/", {"nome": "Nome novo"}, format="json")
        self.api.patch(
            f"/api/captacao/itens/{item_id}/",
            {"checks": [{"criterio": criterio.id, "estado": "pendente"}]},
            format="json",
        )

        check = self.api.get(f"/api/captacao/{self.sessao.id}/").data["itens"][0]["checks"][0]
        self.assertEqual(check["criterio_nome"], nome_antigo)
        self.assertEqual(check["estado"], "pendente")


class AdicionarItemAoConteudoTests(TestCase):
    def setUp(self):
        self.func = Usuario.objects.create_user(username="f2", email="f2@teste.com", password="senha-teste-123")
        self.func.is_staff = False
        cliente = Cliente.objects.create(nome="Cliente X")
        sessao = CaptacaoSessao.objects.create(cliente=cliente, responsavel=self.func, data_captacao=datetime.date(2026, 10, 10))
        self.item = CaptacaoItem.objects.create(sessao=sessao, tema_video="Video 1")
        self.api = APIClient()
        self.api.force_authenticate(Usuario.objects.create_user(
            username="adm3", email="adm3@teste.com", password="senha-teste-123", papel=Usuario.Papel.ADMIN))

    def test_adiciona_um_video_e_nao_duplica(self):
        url = f"/api/captacao/itens/{self.item.id}/adicionar-conteudo/"
        resp = self.api.post(url)
        self.assertEqual(resp.status_code, 201, resp.data)
        self.item.refresh_from_db()
        self.assertEqual(self.item.conteudo.tema, "Video 1")
        self.assertEqual(self.api.post(url).status_code, 400)
        self.assertEqual(Conteudo.objects.count(), 1)

    def test_conteudo_com_ir_para_fila(self):
        resp = self.api.post("/api/conteudos/", {"cliente": self.item.sessao.cliente_id, "tema": "T", "ir_para_fila": True}, format="json")
        self.assertEqual(resp.status_code, 201, resp.data)
        self.assertTrue(ConteudoEdicao.objects.filter(conteudo_id=resp.data["id"]).exists())

    def test_editar_conteudo_com_ir_para_fila(self):
        c = Conteudo.objects.create(cliente=self.item.sessao.cliente, tema="X")
        self.assertFalse(self.api.get(f"/api/conteudos/{c.id}/").data["na_fila"])
        resp = self.api.patch(f"/api/conteudos/{c.id}/", {"ir_para_fila": True}, format="json")
        self.assertEqual(resp.status_code, 200, resp.data)
        self.assertTrue(resp.data["na_fila"])
        self.api.patch(f"/api/conteudos/{c.id}/", {"ir_para_fila": True}, format="json")
        self.assertEqual(ConteudoEdicao.objects.filter(conteudo=c).count(), 1)


class CaptacaoTituloTests(TestCase):
    def test_titulo_opcional_e_salvo(self):
        user = Usuario.objects.create_user(
            username="titulo_teste", email="titulo_teste@teste.com", password="senha-teste-123", papel=Usuario.Papel.ADMIN
        )
        cli = Cliente.objects.create(nome="C")
        api = APIClient(HTTP_HOST="localhost")
        api.force_authenticate(user)
        sem = api.post("/api/captacao/", {"cliente": cli.id, "data_captacao": "2026-11-01"}, format="json")
        self.assertEqual(sem.status_code, 201, sem.data)
        self.assertEqual(sem.data["titulo"], "")
        com = api.post("/api/captacao/", {"cliente": cli.id, "data_captacao": "2026-11-01", "titulo": "Verão"}, format="json")
        self.assertEqual(com.data["titulo"], "Verão")


class LimparCaptacoesTests(TestCase):
    def test_apaga_so_o_que_passou_do_prazo_e_preserva_conteudo(self):
        from datetime import timedelta
        from io import StringIO

        from django.core.management import call_command
        from django.utils import timezone

        cliente = Cliente.objects.create(nome="Cliente Limpeza")
        hoje = datetime.date(2026, 10, 10)
        agora = timezone.now()
        conteudo = Conteudo.objects.create(cliente=cliente, tema="Fica")
        velha_aprovada = CaptacaoSessao.objects.create(
            cliente=cliente, data_captacao=hoje, status="aprovada", aprovado_em=agora - timedelta(days=400)
        )
        CaptacaoItem.objects.create(sessao=velha_aprovada, tema_video="Fica", conteudo=conteudo)
        nova_aprovada = CaptacaoSessao.objects.create(
            cliente=cliente, data_captacao=hoje, status="aprovada", aprovado_em=agora - timedelta(days=10)
        )
        aguardando = CaptacaoSessao.objects.create(cliente=cliente, data_captacao=hoje)

        call_command("limpar_captacoes", stdout=StringIO())

        restantes = set(CaptacaoSessao.objects.values_list("id", flat=True))
        self.assertEqual(restantes, {nova_aprovada.id, aguardando.id})
        self.assertTrue(Conteudo.objects.filter(id=conteudo.id).exists())


class FiltroStatusCaptacaoTests(TestCase):
    def test_filtra_por_status(self):
        admin = Usuario.objects.create_user(
            username="admin_filtro", email="admin_filtro@teste.com", password="senha-teste-123", papel=Usuario.Papel.ADMIN
        )
        cliente = Cliente.objects.create(nome="Cliente Filtro")
        hoje = datetime.date(2026, 10, 10)
        CaptacaoSessao.objects.create(cliente=cliente, data_captacao=hoje)
        CaptacaoSessao.objects.create(cliente=cliente, data_captacao=hoje, status="aprovada")
        api = APIClient(HTTP_HOST="localhost")
        api.force_authenticate(admin)
        self.assertEqual(api.get("/api/captacao/?status=aprovada").data["count"], 1)
        self.assertEqual(api.get("/api/captacao/?status=aguardando_aprovacao").data["count"], 1)


class CaptacaoDuracaoTests(TestCase):
    """Duração da captação (cronômetro do "Iniciar captação"): guardada em segundos, opcional."""

    def setUp(self):
        self.func = Usuario.objects.create_user(username="func_dur", email="func_dur@teste.com", password="senha-teste-123")
        self.cliente = Cliente.objects.create(nome="Cliente Duração")
        self.api = APIClient(HTTP_HOST="localhost")
        self.api.force_authenticate(self.func)

    def _criar(self, **extra):
        dados = {"cliente": self.cliente.id, "responsavel": self.func.id, "data_captacao": "2026-11-25", **extra}
        return self.api.post("/api/captacao/", dados, format="json")

    def test_captacao_sem_duracao_continua_valida(self):
        resp = self._criar()
        self.assertEqual(resp.status_code, 201, resp.data)
        self.assertIsNone(resp.json()["duracao_segundos"])

    def test_salva_e_devolve_a_duracao(self):
        resp = self._criar(duracao_segundos=8400)  # 2h 20m
        self.assertEqual(resp.status_code, 201, resp.data)
        self.assertEqual(resp.json()["duracao_segundos"], 8400)
        self.assertEqual(CaptacaoSessao.objects.get(pk=resp.json()["id"]).duracao_segundos, 8400)

    def test_recusa_duracao_negativa_ou_absurda(self):
        self.assertEqual(self._criar(duracao_segundos=-5).status_code, 400)
        self.assertEqual(self._criar(duracao_segundos=60 * 60 * 24 * 2).status_code, 400)  # mais de 24h

    def test_editar_a_captacao_sem_mandar_duracao_nao_apaga_a_que_existe(self):
        sessao_id = self._criar(duracao_segundos=3600).json()["id"]
        self.api.patch(f"/api/captacao/{sessao_id}/", {"titulo": "Novo título"}, format="json")
        self.assertEqual(CaptacaoSessao.objects.get(pk=sessao_id).duracao_segundos, 3600)


class PesquisaSemAcentoTests(TestCase):
    """A pesquisa da lista de captações ignora acento e maiúscula: "cafe" acha "Café" e vice-versa."""

    def setUp(self):
        self.admin = Usuario.objects.create_user(
            username="admin_busca", email="admin_busca@teste.com", password="senha-teste-123", papel=Usuario.Papel.ADMIN
        )
        self.api = APIClient(HTTP_HOST="localhost")
        self.api.force_authenticate(self.admin)
        self.cliente = Cliente.objects.create(nome="Padaria Pão de Ló")
        self.s1 = self._sessao("Cardápio de verão", ["Café especial", "Bolo de limão", "Açaí na tigela"])
        self.s2 = self._sessao("Intensivo", ["Drink cherry tônica", "Manjericão"], status=CaptacaoSessao.Status.APROVADA)
        self.s3 = self._sessao("Outra", ["Calabresa"])

    def _sessao(self, titulo, temas, status=None):
        sessao = CaptacaoSessao.objects.create(
            cliente=self.cliente, responsavel=self.admin, titulo=titulo, data_captacao=datetime.date(2026, 11, 25),
            **({"status": status} if status else {}),
        )
        for i, tema in enumerate(temas):
            CaptacaoItem.objects.create(sessao=sessao, tema_video=tema, ordem=i)
        return sessao

    def _buscar(self, texto, **extra):
        resp = self.api.get("/api/captacao/", {"search": texto, **extra})
        self.assertEqual(resp.status_code, 200, resp.content)
        return {s["id"] for s in resp.json()["results"]}

    def test_sem_acento_acha_tema_com_acento(self):
        self.assertEqual(self._buscar("cafe"), {self.s1.id})
        self.assertEqual(self._buscar("acai"), {self.s1.id})
        self.assertEqual(self._buscar("manjericao"), {self.s2.id})
        self.assertEqual(self._buscar("tonica"), {self.s2.id})

    def test_com_acento_acha_tema_sem_acento_e_ignora_maiuscula(self):
        self.assertEqual(self._buscar("Café"), {self.s1.id})
        self.assertEqual(self._buscar("CALABRÊSA"), {self.s3.id})
        self.assertEqual(self._buscar("LIMÃO"), {self.s1.id})

    def test_acha_pelo_titulo_e_pelo_nome_do_cliente_sem_acento(self):
        self.assertEqual(self._buscar("cardapio"), {self.s1.id})
        self.assertEqual(self._buscar("pao de lo"), {self.s1.id, self.s2.id, self.s3.id})

    def test_varias_palavras_precisam_aparecer_todas(self):
        self.assertEqual(self._buscar("cafe limao"), {self.s1.id})  # temas diferentes da mesma captação
        self.assertEqual(self._buscar("cafe calabresa"), set())

    def test_parte_da_palavra_basta(self):
        self.assertEqual(self._buscar("espec"), {self.s1.id})

    def test_respeita_o_filtro_de_status_e_nao_duplica(self):
        self.assertEqual(self._buscar("cafe", status="aprovada"), set())
        self.assertEqual(self._buscar("manjericao", status="aprovada"), {self.s2.id})
        resp = self.api.get("/api/captacao/", {"search": "o"})
        ids = [s["id"] for s in resp.json()["results"]]
        self.assertEqual(len(ids), len(set(ids)))

    def test_sem_texto_lista_tudo(self):
        self.assertEqual(self._buscar(""), {self.s1.id, self.s2.id, self.s3.id})

    def test_nao_mostra_captacao_de_cliente_que_o_usuario_nao_acessa(self):
        func = Usuario.objects.create_user(username="func_busca", email="func_busca@teste.com", password="senha-teste-123")
        self.api.force_authenticate(func)
        # sem visibilidade liberada, o funcionário não vê esse cliente (regra existente) — a busca não pode furar isso
        visiveis = {s["id"] for s in self.api.get("/api/captacao/").json()["results"]}
        self.assertTrue(self._buscar("cafe") <= visiveis)  # a busca só estreita o que o usuário já enxerga


class TrocarResponsavelCaptacaoTests(TestCase):
    """Pedido do Leo: na captação, qualquer um da equipe pode trocar o responsável por outro usuário."""

    def setUp(self):
        self.func = Usuario.objects.create_user(username="resp_a", email="resp_a@teste.com", password="senha-teste-123")
        self.outro = Usuario.objects.create_user(username="resp_b", email="resp_b@teste.com", password="senha-teste-123")
        self.cliente = Cliente.objects.create(nome="Hamburgueria Teste")
        self.sessao = CaptacaoSessao.objects.create(
            cliente=self.cliente, responsavel=self.func, data_captacao=datetime.date(2026, 12, 1)
        )
        self.api = APIClient()
        self.api.force_authenticate(self.func)
        self.url = f"/api/captacao/{self.sessao.id}/"

    def test_funcionario_troca_responsavel_por_outro_da_equipe(self):
        resp = self.api.patch(self.url, {"responsavel": self.outro.id}, format="json")
        self.assertEqual(resp.status_code, 200)
        self.sessao.refresh_from_db()
        self.assertEqual(self.sessao.responsavel, self.outro)

    def test_nao_aceita_usuario_desativado(self):
        self.outro.is_active = False
        self.outro.save(update_fields=["is_active"])
        resp = self.api.patch(self.url, {"responsavel": self.outro.id}, format="json")
        self.assertEqual(resp.status_code, 400)
        self.assertIn("responsavel", resp.json())
        self.sessao.refresh_from_db()
        self.assertEqual(self.sessao.responsavel, self.func)

    def test_nao_aceita_usuario_desativado_ao_criar(self):
        self.outro.is_active = False
        self.outro.save(update_fields=["is_active"])
        resp = self.api.post(
            "/api/captacao/",
            {"cliente": self.cliente.id, "responsavel": self.outro.id, "data_captacao": "2026-12-02"},
            format="json",
        )
        self.assertEqual(resp.status_code, 400)

    def test_editar_captacao_de_responsavel_ja_desativado_continua_funcionando(self):
        # quem saiu da equipe continua como responsável das captações antigas; editar outra coisa não pode travar
        self.func.is_active = False
        self.func.save(update_fields=["is_active"])
        self.api.force_authenticate(self.outro)
        resp = self.api.patch(self.url, {"responsavel": self.func.id, "titulo": "Novo título"}, format="json")
        self.assertEqual(resp.status_code, 200)

    def test_trocar_responsavel_nao_muda_conteudos_ja_criados(self):
        conteudo = Conteudo.objects.create(cliente=self.cliente, tema="Smash", responsavel=self.func)
        CaptacaoItem.objects.create(sessao=self.sessao, tema_video="Smash", ordem=0, conteudo=conteudo)
        self.api.patch(self.url, {"responsavel": self.outro.id}, format="json")
        conteudo.refresh_from_db()
        self.assertEqual(conteudo.responsavel, self.func)
