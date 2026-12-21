from datetime import date, timedelta

from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from clientes.models import Cliente
from conteudos.models import Conteudo, ConteudoLegenda
from usuarios.models import Usuario


class ConteudoAvisoTests(TestCase):
    def setUp(self):
        self.usuario = Usuario.objects.create_user(
            username="func_aviso",
            email="func_aviso@teste.com",
            password="senha-teste-123",
        )
        self.api = APIClient()
        self.api.force_authenticate(self.usuario)
        self.cliente = Cliente.objects.create(nome="Cliente Aviso")

    def test_status_programado_cria_filtra_e_conta(self):
        resp = self.api.post(
            "/api/conteudos/",
            {"cliente": self.cliente.id, "tema": "Agendado", "status": "programado"},
            format="json",
        )
        self.assertEqual(resp.status_code, 201, resp.data)
        self.assertEqual(resp.data["status"], "programado")
        Conteudo.objects.create(cliente=self.cliente, tema="Outro")
        lista = self.api.get("/api/conteudos/", {"status": "programado"}).data["results"]
        self.assertEqual([c["tema"] for c in lista], ["Agendado"])
        resumo = self.api.get("/api/conteudos/metricas/resumo/").data
        self.assertEqual(resumo["por_status"]["programado"], 1)
        resp = self.api.patch(f"/api/conteudos/{resp.data['id']}/", {"status": "ajuste"}, format="json")
        self.assertEqual(resp.data["status"], "ajuste")

    def test_cria_e_edita_conteudo_com_aviso(self):
        resp = self.api.post(
            "/api/conteudos/",
            {"cliente": self.cliente.id, "tema": "Loja não abre", "aviso": True},
            format="json",
        )
        self.assertEqual(resp.status_code, 201, resp.data)
        self.assertTrue(resp.data["aviso"])

        resp = self.api.patch(
            f"/api/conteudos/{resp.data['id']}/",
            {"aviso": False},
            format="json",
        )
        self.assertEqual(resp.status_code, 200, resp.data)
        self.assertFalse(resp.data["aviso"])

    def test_aviso_padrao_e_falso(self):
        resp = self.api.post(
            "/api/conteudos/",
            {"cliente": self.cliente.id, "tema": "Post normal"},
            format="json",
        )
        self.assertEqual(resp.status_code, 201, resp.data)
        self.assertFalse(resp.data["aviso"])


class ConteudoDatasProducaoTests(TestCase):
    def setUp(self):
        self.usuario = Usuario.objects.create_user(
            username="func_datas",
            email="func_datas@teste.com",
            password="senha-teste-123",
        )
        self.api = APIClient()
        self.api.force_authenticate(self.usuario)
        self.cliente = Cliente.objects.create(nome="Cliente Datas")

    def test_cria_conteudo_com_datas_de_producao(self):
        resp = self.api.post(
            "/api/conteudos/",
            {
                "cliente": self.cliente.id,
                "tema": "Vídeo do cardápio",
                "data_inicio": "2026-10-01",
                "data_entrega": "2026-10-05",
            },
            format="json",
        )
        self.assertEqual(resp.status_code, 201, resp.data)
        self.assertEqual(resp.data["data_inicio"], "2026-10-01")
        self.assertEqual(resp.data["data_entrega"], "2026-10-05")

    def test_datas_sao_opcionais_e_editaveis(self):
        resp = self.api.post(
            "/api/conteudos/",
            {"cliente": self.cliente.id, "tema": "Sem datas"},
            format="json",
        )
        self.assertEqual(resp.status_code, 201, resp.data)
        self.assertIsNone(resp.data["data_inicio"])
        self.assertIsNone(resp.data["data_entrega"])

        resp = self.api.patch(
            f"/api/conteudos/{resp.data['id']}/",
            {"data_entrega": "2026-10-20"},
            format="json",
        )
        self.assertEqual(resp.status_code, 200, resp.data)
        self.assertEqual(resp.data["data_entrega"], "2026-10-20")


class ConteudoMetricasTempoMedioTests(TestCase):
    URL = "/api/conteudos/metricas/tempo-medio/"

    def setUp(self):
        self.usuario = Usuario.objects.create_user(
            username="func_metricas",
            email="func_metricas@teste.com",
            password="senha-teste-123",
        )
        self.api = APIClient()
        self.api.force_authenticate(self.usuario)
        self.cliente = Cliente.objects.create(nome="Cliente Métricas")
        self.outro = Cliente.objects.create(nome="Outro Cliente")

    def _conteudo(self, cliente, inicio, entrega, tema="Vídeo"):
        return Conteudo.objects.create(
            cliente=cliente, tema=tema, data_inicio=inicio, data_entrega=entrega
        )

    def test_sem_dados_devolve_null(self):
        resp = self.api.get(self.URL)
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data, {"tempo_medio_dias": None, "quantidade": 0})

    def test_media_em_dias_com_uma_casa(self):
        self._conteudo(self.cliente, "2026-10-01", "2026-10-04")  # 3 dias
        self._conteudo(self.cliente, "2026-10-01", "2026-10-05")  # 4 dias
        resp = self.api.get(self.URL)
        self.assertEqual(resp.data, {"tempo_medio_dias": 3.5, "quantidade": 2})

    def test_ignora_sem_datas_ou_entrega_antes_do_inicio(self):
        self._conteudo(self.cliente, "2026-10-01", "2026-10-03")  # 2 dias
        self._conteudo(self.cliente, None, "2026-10-03")
        self._conteudo(self.cliente, "2026-10-01", None)
        self._conteudo(self.cliente, "2026-10-10", "2026-10-05")
        resp = self.api.get(self.URL)
        self.assertEqual(resp.data, {"tempo_medio_dias": 2.0, "quantidade": 1})

    def test_filtra_por_cliente_e_por_mes_da_entrega(self):
        self._conteudo(self.cliente, "2026-09-28", "2026-10-02")  # 4 dias, entrega em outubro
        self._conteudo(self.cliente, "2026-09-01", "2026-09-03")  # entrega em setembro
        self._conteudo(self.outro, "2026-10-01", "2026-10-11")  # outro cliente
        resp = self.api.get(self.URL, {"cliente": self.cliente.id, "mes": "2026-10"})
        self.assertEqual(resp.data, {"tempo_medio_dias": 4.0, "quantidade": 1})
        resp = self.api.get(self.URL, {"mes": "2026-10"})
        self.assertEqual(resp.data["quantidade"], 2)

    def test_parametros_invalidos_dao_400(self):
        self.assertEqual(self.api.get(self.URL, {"mes": "outubro"}).status_code, 400)
        self.assertEqual(self.api.get(self.URL, {"mes": "2026-13"}).status_code, 400)
        self.assertEqual(self.api.get(self.URL, {"cliente": "abc"}).status_code, 400)

    def test_exige_autenticacao(self):
        self.assertEqual(APIClient().get(self.URL).status_code, 401)


class ConteudoFiltroPorDataTests(TestCase):
    def setUp(self):
        self.usuario = Usuario.objects.create_user(
            username="func_filtro", email="func_filtro@teste.com", password="senha-teste-123"
        )
        self.api = APIClient()
        self.api.force_authenticate(self.usuario)
        cliente = Cliente.objects.create(nome="Cliente Filtro")
        for tema, data in (("agosto", "2026-08-15"), ("setembro", "2026-09-10"), ("outubro", "2026-10-05"), ("sem data", None)):
            Conteudo.objects.create(cliente=cliente, tema=tema, data_publicacao=data)

    def temas(self, **params):
        resp = self.api.get("/api/conteudos/", params)
        self.assertEqual(resp.status_code, 200, resp.data)
        return sorted(c["tema"] for c in resp.data["results"])

    def test_sem_filtro_traz_tudo(self):
        self.assertEqual(self.temas(), ["agosto", "outubro", "sem data", "setembro"])

    def test_publicado_desde(self):
        self.assertEqual(self.temas(publicado_desde="2026-09-10"), ["outubro", "setembro"])

    def test_publicado_ate(self):
        self.assertEqual(self.temas(publicado_ate="2026-09-10"), ["agosto", "setembro"])

    def test_intervalo_e_combinacao_com_outros_filtros(self):
        self.assertEqual(self.temas(publicado_desde="2026-09-01", publicado_ate="2026-09-30"), ["setembro"])
        self.assertEqual(self.temas(publicado_desde="2026-09-01", status="aprovado"), [])

    def test_data_invalida_da_400(self):
        self.assertEqual(self.api.get("/api/conteudos/", {"publicado_desde": "ontem"}).status_code, 400)


class ConteudoMetricasHistoricoTests(TestCase):
    URL = "/api/conteudos/metricas/historico/"

    def setUp(self):
        self.usuario = Usuario.objects.create_user(
            username="func_historico", email="func_historico@teste.com", password="senha-teste-123"
        )
        self.api = APIClient()
        self.api.force_authenticate(self.usuario)
        self.cliente = Cliente.objects.create(nome="Cliente Histórico")
        self.outro = Cliente.objects.create(nome="Outro Cliente")
        hoje = timezone.localdate()
        self.mes_atual = hoje.replace(day=1)

    def _mes_atras(self, n):
        mes = self.mes_atual.year * 12 + self.mes_atual.month - 1 - n
        return date(mes // 12, mes % 12 + 1, 1)

    def _conteudo(self, quando, status=Conteudo.Status.RASCUNHO, cliente=None, dia=1):
        return Conteudo.objects.create(
            cliente=cliente or self.cliente,
            tema="Vídeo",
            status=status,
            data_publicacao=None if quando is None else quando.replace(day=dia),
        )

    def test_sem_dados_devolve_12_meses_zerados_do_mais_antigo_ao_atual(self):
        resp = self.api.get(self.URL)
        self.assertEqual(resp.status_code, 200)
        meses = resp.data["meses"]
        self.assertEqual(len(meses), 12)
        self.assertEqual(meses[0]["mes"], self._mes_atras(11).strftime("%Y-%m"))
        self.assertEqual(meses[-1]["mes"], self.mes_atual.strftime("%Y-%m"))
        self.assertEqual(meses[3], {"mes": meses[3]["mes"], "total": 0, "aprovados": 0, "publicados": 0, "atrasados": 0})

    def test_conta_total_aprovados_publicados_e_atrasados_do_mes(self):
        # mês já passado: o programado foi publicado; aprovado sem programar não conta como
        # publicado nem como atrasado; o resto está atrasado
        mes = self._mes_atras(2)
        self._conteudo(mes, Conteudo.Status.APROVADO)
        self._conteudo(mes, Conteudo.Status.APROVADO)
        self._conteudo(mes, Conteudo.Status.PROGRAMADO)
        self._conteudo(mes, Conteudo.Status.RASCUNHO)
        resp = self.api.get(self.URL)
        item = next(m for m in resp.data["meses"] if m["mes"] == mes.strftime("%Y-%m"))
        self.assertEqual(item, {"mes": item["mes"], "total": 4, "aprovados": 2, "publicados": 1, "atrasados": 1})

    def test_programado_com_data_passada_e_publicado_e_nao_atrasado(self):
        mes = self._mes_atras(2)
        self._conteudo(mes, Conteudo.Status.PROGRAMADO)
        resp = self.api.get(self.URL)
        item = next(m for m in resp.data["meses"] if m["mes"] == mes.strftime("%Y-%m"))
        self.assertEqual(item, {"mes": item["mes"], "total": 1, "aprovados": 0, "publicados": 1, "atrasados": 0})

    def test_aprovado_com_data_futura_nao_e_publicado_nem_atrasado(self):
        hoje = timezone.localdate()
        Conteudo.objects.create(
            cliente=self.cliente, tema="Futuro", status=Conteudo.Status.APROVADO,
            data_publicacao=hoje + timedelta(days=1),
        )
        Conteudo.objects.create(
            cliente=self.cliente, tema="Futuro pendente", status=Conteudo.Status.RASCUNHO,
            data_publicacao=hoje + timedelta(days=1),
        )
        resp = self.api.get(self.URL, {"meses": 3})
        for item in resp.data["meses"]:
            self.assertEqual(item["publicados"], 0)
            self.assertEqual(item["atrasados"], 0)

    def test_ignora_sem_data_e_fora_da_janela(self):
        self._conteudo(None)
        self._conteudo(self._mes_atras(5))
        resp = self.api.get(self.URL, {"meses": 3})
        self.assertEqual(len(resp.data["meses"]), 3)
        self.assertEqual(sum(m["total"] for m in resp.data["meses"]), 0)

    def test_filtra_por_cliente(self):
        self._conteudo(self._mes_atras(1))
        self._conteudo(self._mes_atras(1), cliente=self.outro)
        todos = self.api.get(self.URL).data["meses"]
        so_um = self.api.get(self.URL, {"cliente": self.cliente.id}).data["meses"]
        self.assertEqual(sum(m["total"] for m in todos), 2)
        self.assertEqual(sum(m["total"] for m in so_um), 1)

    def test_parametros_invalidos_dao_400(self):
        self.assertEqual(self.api.get(self.URL, {"meses": "abc"}).status_code, 400)
        self.assertEqual(self.api.get(self.URL, {"meses": "0"}).status_code, 400)
        self.assertEqual(self.api.get(self.URL, {"meses": "61"}).status_code, 400)
        self.assertEqual(self.api.get(self.URL, {"cliente": "abc"}).status_code, 400)

    def test_exige_autenticacao(self):
        self.assertEqual(APIClient().get(self.URL).status_code, 401)


class PaginacaoTests(TestCase):
    def test_page_size_ate_200_e_sem_n_mais_1(self):
        user = Usuario.objects.create_user(username="p", email="p@teste.com", password="senha-teste-123")
        cli = Cliente.objects.create(nome="Cliente P")
        for i in range(30):
            c = Conteudo.objects.create(cliente=cli, tema=f"t{i}")
            ConteudoLegenda.objects.create(conteudo=c, texto="x")
        api = APIClient()
        api.force_authenticate(user)
        self.assertEqual(len(api.get("/api/conteudos/").data["results"]), 20)
        with self.assertNumQueries(2):  # contagem + página (legenda, cliente e responsável vêm junto)
            resp = api.get("/api/conteudos/?page_size=200")
        self.assertEqual(len(resp.data["results"]), 30)


class ResumoDashboardTests(TestCase):
    def test_resumo(self):
        from datetime import timedelta

        from django.utils import timezone

        hoje = timezone.localdate()
        user = Usuario.objects.create_user(username="r", email="r@teste.com", password="senha-teste-123")
        cli = Cliente.objects.create(nome="Cliente R")
        Conteudo.objects.create(cliente=cli, tema="sem data")
        Conteudo.objects.create(cliente=cli, tema="futuro", status="aprovado", data_publicacao=hoje + timedelta(days=2))
        Conteudo.objects.create(cliente=cli, tema="passado", status="aprovado", data_publicacao=hoje - timedelta(days=2))
        api = APIClient()
        api.force_authenticate(user)
        d = api.get("/api/conteudos/metricas/resumo/").data
        self.assertEqual(d["total"], 3)
        self.assertEqual(d["por_status"]["aprovado"], 2)
        self.assertEqual(d["por_status"]["rascunho"], 1)
        self.assertEqual(d["veiculacao"], {"nao_programado": 1, "programado": 1, "publicado": 1})
        self.assertEqual(len(d["recentes"]), 3)


class ConteudosRecentesTests(TestCase):
    def test_recentes_desde_esconde_antigos_e_mantem_sem_data(self):
        hoje = timezone.localdate()
        user = Usuario.objects.create_user(username="rc", email="rc@teste.com", password="senha-teste-123")
        cli = Cliente.objects.create(nome="Cliente RC")
        Conteudo.objects.create(cliente=cli, tema="sem data")
        Conteudo.objects.create(cliente=cli, tema="novo", data_publicacao=hoje - timedelta(days=3))
        Conteudo.objects.create(cliente=cli, tema="antigo", data_publicacao=hoje - timedelta(days=20))
        api = APIClient()
        api.force_authenticate(user)
        corte = (hoje - timedelta(days=14)).isoformat()
        temas = {c["tema"] for c in api.get("/api/conteudos/", {"recentes_desde": corte}).data["results"]}
        self.assertEqual(temas, {"sem data", "novo"})
        self.assertEqual(len(api.get("/api/conteudos/").data["results"]), 3)



class PesquisaConteudosSemAcentoTests(TestCase):
    """A busca da tela Conteúdos ("Buscar tema/cliente") ignora acento e maiúscula."""

    def setUp(self):
        self.usuario = Usuario.objects.create_user(
            username="func_busca_cont", email="func_busca_cont@teste.com", password="senha-teste-123"
        )
        self.api = APIClient(HTTP_HOST="localhost")
        self.api.force_authenticate(self.usuario)
        self.cliente = Cliente.objects.create(nome="Padaria Pão de Ló")
        self.outro = Cliente.objects.create(nome="Clínica Vida Plena")
        self.c1 = Conteudo.objects.create(cliente=self.cliente, tema="Café da manhã especial", status="rascunho")
        self.c2 = Conteudo.objects.create(cliente=self.cliente, tema="Promoção de almoço", status="aprovado")
        self.c3 = Conteudo.objects.create(cliente=self.outro, tema="Exame disponível")

    def _buscar(self, texto, **extra):
        resp = self.api.get("/api/conteudos/", {"search": texto, **extra})
        self.assertEqual(resp.status_code, 200, resp.content)
        return {c["id"] for c in resp.json()["results"]}

    def test_sem_acento_acha_tema_com_acento(self):
        self.assertEqual(self._buscar("cafe da manha"), {self.c1.id})
        self.assertEqual(self._buscar("promocao"), {self.c2.id})

    def test_com_acento_e_maiuscula_acha_tema_sem_acento(self):
        self.assertEqual(self._buscar("EXAMÉ"), {self.c3.id})
        self.assertEqual(self._buscar("Éxame"), {self.c3.id})
        self.assertEqual(self._buscar("ALMOÇO"), {self.c2.id})

    def test_acha_pelo_nome_do_cliente_sem_acento(self):
        self.assertEqual(self._buscar("clinica"), {self.c3.id})
        self.assertEqual(self._buscar("pao de lo"), {self.c1.id, self.c2.id})

    def test_varias_palavras_precisam_aparecer_todas(self):
        self.assertEqual(self._buscar("padaria cafe"), {self.c1.id})
        self.assertEqual(self._buscar("padaria exame"), set())

    def test_combina_com_outros_filtros(self):
        self.assertEqual(self._buscar("padaria", status="aprovado"), {self.c2.id})

    def test_sem_texto_lista_tudo(self):
        self.assertEqual(self._buscar(""), {self.c1.id, self.c2.id, self.c3.id})
