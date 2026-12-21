import { useEffect, useState } from "react";
import { Link, useBlocker } from "react-router-dom";
import { api, buscarTodos, buscarClientes } from "../api/client";
import { CampoData, dataCompleta } from "../components/CampoDataHora";
import { IconeLapis } from "../components/Icones";
import { useAuth } from "../context/AuthContext";
import { colunasDaSessao, exportarCaptacaoPdf } from "../utils/captacaoPdf";
import { formatarCronometro, formatarDuracao } from "../utils/datas";
import "./Clientes.css";
import "./Captacao.css";

/*
  Migrado de frontend/src/pages/relatorio_gravacao.html.
  Lista geral de sessões de captação (todos os clientes) + formulário de
  nova captação, consumindo GET/POST /api/captacao/ e /api/captacao/itens/.

  Critérios do checklist vêm de /api/captacao/criterios/ (compartilhados com
  a equipe; só Admin cria, renomeia e remove — remover um critério que já
  tem checks só o desativa no backend). Desmarcar um critério na lateral vale
  SÓ para a captação que está sendo preenchida (estado local `ocultos`), não
  muda nada pros outros. Os checks dos critérios visíveis vão aninhados no
  POST de cada item.

  "Iniciar captação": liga um cronômetro (canto superior direito) e TRAVA a saída da tela (menu, voltar
  do navegador, fechar a aba) até clicar em "Encerrar captação" — antes, um clique errado em outra aba
  fazia perder tudo. O rascunho e a hora de início ficam guardados no navegador enquanto a captação
  não é salva, então nem recarregar a página apaga o que foi preenchido. Ao encerrar, a duração
  (segundos) vai junto no "Salvar captação" e aparece ao lado da data ("2h 20m").

  Admin pode EDITAR uma captação já salva ("Editar" em Captações recentes):
  o formulário é preenchido com o que o funcionário salvou (cliente, data,
  relatório, temas e checks) e "Salvar alterações" faz PATCH da sessão,
  PATCH/POST/DELETE dos itens. Em captação já aprovada, os temas que já
  viraram conteúdo na Fila não mudam de nome nem podem ser removidos.
*/

const ESTADOS = ["pendente", "concluido", "nao_aplicavel"];
const ESTADO_LABEL = { pendente: "Pendente", concluido: "Concluído", nao_aplicavel: "Não se aplica" };

const STATUS_SESSAO = {
  rascunho: "Rascunho",
  aguardando_aprovacao: "Aguardando aprovação",
  aprovada: "Aprovada",
};

// Filtros da lista: cada um busca só as captações daquele status (a lista não cresce sem fim).
const FILTROS_SESSAO = [
  { status: "aprovada", label: "Aprovadas" },
  { status: "aguardando_aprovacao", label: "Aguardando" },
];

// Espelha CaptacaoItem.Formato no backend: só "video" entra na Fila de Edições na aprovação.
const FORMATO_OPTIONS = [
  { value: "video", label: "Vídeo" },
  { value: "foto", label: "Foto" },
];

// itemId/conteudo só existem quando o vídeo veio de uma captação salva (modo edição).
function novoVideo() {
  return { id: crypto.randomUUID(), itemId: null, conteudo: null, tema_video: "", formato: "video", checks: {} }; // critério sem entrada = pendente
}

// Rascunho da captação em andamento (por usuário), guardado no navegador até ser salva.
const chaveRascunho = (userId) => `captacao_em_andamento_${userId}`;
function lerRascunho(userId) {
  try { return JSON.parse(localStorage.getItem(chaveRascunho(userId))); } catch { return null; }
}
function apagarRascunho(userId) {
  try { localStorage.removeItem(chaveRascunho(userId)); } catch { /* sem acesso ao armazenamento */ }
}

const formatarData = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString("pt-BR");
const nomeUsuario = (u) => (u ? `${u.first_name || ""} ${u.last_name || ""}`.trim() || u.email : "");

// Bolinha de um critério na lista de captações: verde = concluído, vermelho = não se aplica, cinza = pendente.
function Bolinha({ estado, titulo }) {
  return (
    <span className={`bolinha ${estado}`} title={titulo} aria-label={titulo}>
      {estado === "concluido" ? "✓" : estado === "nao_aplicavel" ? "—" : ""}
    </span>
  );
}

// Resumo de uma captação salva: vídeos completos (sem pendência) e checks aplicáveis concluídos.
function resumoSessao(itens) {
  let completos = 0;
  itens.forEach((i) => {
    if (!(i.checks || []).some((c) => c.estado === "pendente")) completos += 1;
  });
  return { completos, total: itens.length };
}

export default function Captacao() {
  const { user } = useAuth();
  const isAdmin = user?.papel === "admin";
  const [clientes, setClientes] = useState([]);
  const [sessoes, setSessoes] = useState([]);
  const [clienteId, setClienteId] = useState("");
  const [dataCaptacao, setDataCaptacao] = useState("");
  const [titulo, setTitulo] = useState("");
  const [observacoes, setObservacoes] = useState("");
  const [videos, setVideos] = useState([novoVideo(), novoVideo(), novoVideo()]);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const [mensagem, setMensagem] = useState("");
  const [editando, setEditando] = useState(null); // captação salva sendo editada pelo Admin
  const [nomesSalvos, setNomesSalvos] = useState({}); // { criterioId: nome } que a captação editada tinha quando foi criada
  const [usuarios, setUsuarios] = useState([]);
  const [responsavelId, setResponsavelId] = useState(""); // "" = quem está logado (captação nova)
  const [aprovandoId, setAprovandoId] = useState(null);
  const [filtroStatus, setFiltroStatus] = useState("aprovada");
  const [busca, setBusca] = useState(""); // pesquisa por tema do vídeo (vai pro servidor)
  const [abertas, setAbertas] = useState({}); // captações salvas com a lista aberta (começa tudo fechado)
  const [soPendencias, setSoPendencias] = useState({}); // captações com o filtro "só pendências" ligado
  const [obsAbertas, setObsAbertas] = useState({}); // relatórios (observações) expandidos
  const [gerandoPdfId, setGerandoPdfId] = useState(null);
  const [temMais, setTemMais] = useState(false);
  const [paginaSessoes, setPaginaSessoes] = useState(1);
  const [totalSessoes, setTotalSessoes] = useState(0);
  const [carregandoMais, setCarregandoMais] = useState(false);
  const [criterios, setCriterios] = useState([]);
  const [carregandoCriterios, setCarregandoCriterios] = useState(true);
  const [editandoCriterio, setEditandoCriterio] = useState(null); // { id, label } em edição
  const [ocultos, setOcultos] = useState(() => new Set()); // critérios desligados só nesta captação
  // Cronômetro: { ativo, acumuladoMs, retomadoEm }. null = nunca iniciado.
  //  - rodando: ativo e retomadoEm (ms) preenchido; o tempo = acumuladoMs + (agora - retomadoEm)
  //  - pausado: ativo e retomadoEm null (a tela continua travada: a captação ainda está aberta)
  //  - encerrado: ativo false; acumuladoMs guarda o total, e dá para retomar de onde parou
  const [cron, setCron] = useState(null);
  const [agora, setAgora] = useState(() => Date.now());
  const [avisoSaida, setAvisoSaida] = useState(false);
  const travada = !!cron?.ativo; // captação aberta: a saída da tela fica bloqueada
  const rodando = travada && cron.retomadoEm !== null;
  const pausada = travada && cron.retomadoEm === null;
  const emAndamento = cron !== null; // há uma captação nova com cronômetro ainda não salva
  const decorridoMs = cron ? cron.acumuladoMs + (rodando ? agora - cron.retomadoEm : 0) : 0;
  const duracao = cron && !cron.ativo ? Math.round(cron.acumuladoMs / 1000) : null; // segundos da captação encerrada

  // Trava a saída enquanto grava: menu/voltar (roteador) e fechar/recarregar a aba (navegador).
  const bloqueador = useBlocker(travada);
  useEffect(() => {
    if (bloqueador.state === "blocked") {
      bloqueador.reset();
      setAvisoSaida(true);
    }
  }, [bloqueador]);
  useEffect(() => {
    if (!travada) return undefined;
    const avisar = (e) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", avisar);
    return () => window.removeEventListener("beforeunload", avisar);
  }, [travada]);

  // Relógio: recalcula a cada segundo a partir da hora de retomada (não deriva com a aba em segundo plano).
  useEffect(() => {
    if (!rodando) return undefined;
    setAgora(Date.now());
    const t = setInterval(() => setAgora(Date.now()), 1000);
    return () => clearInterval(t);
  }, [rodando]);

  // Restaura uma captação que ficou em andamento (página recarregada sem querer).
  useEffect(() => {
    const r = user?.id ? lerRascunho(user.id) : null;
    if (!r) return;
    setClienteId(r.clienteId || "");
    setDataCaptacao(r.dataCaptacao || "");
    setTitulo(r.titulo || "");
    setObservacoes(r.observacoes || "");
    setResponsavelId(r.responsavelId || "");
    if (r.videos?.length) setVideos(r.videos);
    setOcultos(new Set(r.ocultos || []));
    if (r.cron) setCron(r.cron);
    else if (r.duracao != null) setCron({ ativo: false, acumuladoMs: r.duracao * 1000, retomadoEm: null }); // rascunho da versão anterior
    else if (r.inicio) setCron({ ativo: true, acumuladoMs: 0, retomadoEm: r.inicio });
  }, [user?.id]);

  // Guarda o rascunho a cada mudança enquanto a captação não foi salva.
  useEffect(() => {
    if (!user?.id || !emAndamento) return;
    try {
      localStorage.setItem(chaveRascunho(user.id), JSON.stringify({
        cron, clienteId, dataCaptacao, titulo, observacoes, responsavelId, videos, ocultos: [...ocultos],
      }));
    } catch { /* sem espaço/acesso: segue sem rascunho */ }
  }, [user?.id, emAndamento, cron, clienteId, dataCaptacao, titulo, observacoes, responsavelId, videos, ocultos]);

  function iniciarCaptacao() {
    setErro("");
    setMensagem("");
    setAvisoSaida(false);
    setCron({ ativo: true, acumuladoMs: 0, retomadoEm: Date.now() });
  }

  function pausarCaptacao() {
    const t = Date.now();
    setCron((c) => (c?.retomadoEm ? { ...c, acumuladoMs: c.acumuladoMs + (t - c.retomadoEm), retomadoEm: null } : c));
  }

  function continuarCaptacao() {
    setAgora(Date.now());
    setCron((c) => (c ? { ...c, retomadoEm: Date.now() } : c));
  }

  function encerrarCaptacao() {
    const t = Date.now();
    setCron((c) => (c ? { ativo: false, acumuladoMs: c.acumuladoMs + (c.retomadoEm ? t - c.retomadoEm : 0), retomadoEm: null } : c));
    setAvisoSaida(false);
  }

  // Depois de encerrar: volta a gravar do tempo em que parou.
  function retomarCaptacao() {
    setErro("");
    setAgora(Date.now());
    setCron((c) => (c ? { ativo: true, acumuladoMs: c.acumuladoMs, retomadoEm: Date.now() } : c));
  }

  function zerarCronometro() {
    setCron(null);
    setAvisoSaida(false);
  }

  useEffect(() => {
    buscarClientes().then(setClientes).catch(() => {});
    carregarCriterios();
    buscarTodos("/usuarios/").then(setUsuarios).catch(() => {});
  }, []); // a lista de captações é carregada pelo efeito da pesquisa (roda também na montagem)

  async function carregarCriterios() {
    setCarregandoCriterios(true);
    try {
      const { data } = await api.get("/captacao/criterios/");
      setCriterios(data);
    } catch {
      setErro("Não foi possível carregar os critérios da captação.");
    } finally {
      setCarregandoCriterios(false);
    }
  }

  function carregarSessoes(status = filtroStatus, termo = busca) {
    api.get("/captacao/", { params: { status, ...(termo.trim() && { search: termo.trim() }) } })
      .then(({ data }) => {
        setSessoes(data.results ?? data);
        setTemMais(!!data.next);
        setPaginaSessoes(1);
        setTotalSessoes(data.count ?? (data.results ?? data).length);
      })
      .catch(() => {});
  }

  function trocarFiltro(status) {
    setFiltroStatus(status);
    setSessoes([]);
    carregarSessoes(status, busca);
  }

  // Pesquisa com pequeno atraso para não chamar a API a cada tecla.
  useEffect(() => {
    const t = setTimeout(() => carregarSessoes(filtroStatus, busca), 350);
    return () => clearTimeout(t);
  }, [busca]);

  async function carregarMaisSessoes() {
    setCarregandoMais(true);
    try {
      const { data } = await api.get("/captacao/", { params: { status: filtroStatus, page: paginaSessoes + 1, ...(busca.trim() && { search: busca.trim() }) } });
      setSessoes((ss) => [...ss, ...data.results]);
      setTemMais(!!data.next);
      setPaginaSessoes((p) => p + 1);
    } catch {
      setErro("Não foi possível carregar mais captações.");
    } finally {
      setCarregandoMais(false);
    }
  }

  // ADM aprova: cada tema vira um conteúdo do cliente e entra na Fila de Edições.
  async function aprovarSessao(sessao) {
    setAprovandoId(sessao.id);
    setErro("");
    try {
      await api.post(`/captacao/${sessao.id}/aprovar/`);
      setSessoes((ss) => ss.filter((s) => s.id !== sessao.id));
      setTotalSessoes((t) => Math.max(0, t - 1));
    } catch (err) {
      setErro(err?.response?.data?.detail || "Não foi possível aprovar a captação.");
    } finally {
      setAprovandoId(null);
    }
  }

  async function exportarPdf(sessao) {
    setGerandoPdfId(sessao.id);
    setErro("");
    try {
      await exportarCaptacaoPdf({
        sessao,
        clienteNome: clientes.find((c) => c.id === sessao.cliente)?.nome || `Cliente #${sessao.cliente}`,
        responsavelNome: nomeUsuario(usuarios.find((u) => u.id === sessao.responsavel)),
        criterios,
        statusLabel: STATUS_SESSAO[sessao.status] || sessao.status,
      });
    } catch {
      setErro("Não foi possível gerar o PDF da captação.");
    } finally {
      setGerandoPdfId(null);
    }
  }

  function atualizarVideo(id, campo, valor) {
    setVideos((vs) => vs.map((v) => (v.id === id ? { ...v, [campo]: valor } : v)));
  }

  function alternarCheck(videoId, criterio) {
    setVideos((vs) => vs.map((v) => {
      if (v.id !== videoId) return v;
      const atual = v.checks[criterio] || "pendente";
      const proximo = ESTADOS[(ESTADOS.indexOf(atual) + 1) % ESTADOS.length];
      return { ...v, checks: { ...v.checks, [criterio]: proximo } };
    }));
  }

  function checkClass(estado) {
    if (estado === "concluido") return "check-pill checked";
    if (estado === "nao_aplicavel") return "check-pill na";
    return "check-pill";
  }

  function checkIcon(estado) {
    if (estado === "concluido") {
      return <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>;
    }
    if (estado === "nao_aplicavel") return <span style={{ color: "var(--text-muted)", fontSize: 13 }}>—</span>;
    return null;
  }

  const criteriosAtivos = criterios.filter((c) => c.ativo);
  const criteriosRemovidos = criterios.filter((c) => !c.ativo);
  const criteriosVisiveis = criteriosAtivos.filter((c) => !ocultos.has(c.id));
  // Equipe ativa; quem já era responsável continua na lista mesmo se a conta foi desativada.
  const opcoesResponsavel = usuarios.filter((u) => u.is_active || String(u.id) === responsavelId);

  const nomeCriterio = (c) => (editando && nomesSalvos[c.id]) || c.nome;
  const estadoDe = (video, key) => video.checks[key] || "pendente";

  // Progresso do checklist: só vídeos com tema e só critérios ativos.
  const progresso = (() => {
    const preenchidos = videos.filter((v) => v.tema_video.trim());
    let concluidos = 0;
    let aplicaveis = 0;
    preenchidos.forEach((v) => criteriosVisiveis.forEach((c) => {
      if (estadoDe(v, c.id) === "nao_aplicavel") return;
      aplicaveis += 1;
      if (estadoDe(v, c.id) === "concluido") concluidos += 1;
    }));
    return { concluidos, aplicaveis };
  })();

  // Liga/desliga o critério só nesta captação (não grava no servidor).
  function alternarCriterio(id) {
    setOcultos((atual) => {
      const novo = new Set(atual);
      if (novo.has(id)) novo.delete(id);
      else novo.add(id);
      return novo;
    });
  }

  async function confirmarNomeCriterio() {
    const nome = editandoCriterio?.label.trim();
    if (nome && editandoCriterio?.id) {
      try {
        const { data } = await api.patch(`/captacao/criterios/${editandoCriterio.id}/`, { nome });
        setCriterios((cs) => cs.map((c) => (c.id === data.id ? data : c)));
      } catch {
        setErro("Não foi possível renomear o critério.");
      }
    }
    setEditandoCriterio(null);
  }

  async function adicionarCriterio() {
    try {
      const { data } = await api.post("/captacao/criterios/", {
        nome: "Novo critério",
        ordem: criterios.length + 1,
      });
      setCriterios((cs) => [...cs, data]);
      setEditandoCriterio({ id: data.id, label: data.nome });
    } catch {
      setErro("Apenas administradores podem adicionar critérios.");
    }
  }

  // Admin: remove da lista da equipe. Se já tem checks salvos, o backend só desativa.
  async function removerCriterio(id) {
    try {
      await api.delete(`/captacao/criterios/${id}/`);
      await carregarCriterios();
    } catch {
      setErro("Não foi possível remover o critério.");
    }
  }

  // Admin: traz de volta os critérios removidos que o backend só desativou.
  async function restaurarRemovidos() {
    try {
      await Promise.all(criteriosRemovidos.map((c) => api.patch(`/captacao/criterios/${c.id}/`, { ativo: true })));
      await carregarCriterios();
    } catch {
      setErro("Não foi possível restaurar os critérios.");
    }
  }

  function limparFormulario() {
    setClienteId("");
    setDataCaptacao("");
    setTitulo("");
    setObservacoes("");
    setResponsavelId("");
    setVideos([novoVideo(), novoVideo(), novoVideo()]);
    setOcultos(new Set());
    setEditando(null);
    setCron(null);
    setAvisoSaida(false);
    if (user?.id) apagarRascunho(user.id);
  }

  // Admin: carrega uma captação salva no formulário pra corrigir.
  function abrirEdicao(sessao) {
    const itens = sessao.itens || [];
    const comChecks = itens.filter((i) => i.checks?.length);
    // Critério sem nenhum check salvo nesta captação = estava desligado nela.
    const usados = new Set(comChecks.flatMap((i) => i.checks.map((c) => c.criterio)));
    setEditando(sessao);
    setNomesSalvos(Object.fromEntries(comChecks.flatMap((i) => i.checks).filter((c) => c.criterio_nome).map((c) => [c.criterio, c.criterio_nome])));
    setClienteId(String(sessao.cliente));
    setDataCaptacao(sessao.data_captacao);
    setTitulo(sessao.titulo || "");
    setObservacoes(sessao.observacoes || "");
    setResponsavelId(sessao.responsavel ? String(sessao.responsavel) : "");
    setVideos(itens.length ? itens.map((i) => ({
      id: crypto.randomUUID(),
      itemId: i.id,
      conteudo: i.conteudo,
      tema_video: i.tema_video,
      formato: i.formato || "video",
      checks: Object.fromEntries((i.checks || []).map((c) => [c.criterio, c.estado])),
    })) : [novoVideo()]);
    setOcultos(new Set(comChecks.length ? criteriosAtivos.filter((c) => !usados.has(c.id)).map((c) => c.id) : []));
    setErro("");
    setMensagem("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  // Checks de um vídeo: critérios visíveis + "não se aplica" pros desligados que já tinham check salvo.
  function checksDoVideo(video) {
    const visiveis = criteriosVisiveis.map((c) => ({ criterio: c.id, estado: estadoDe(video, c.id) }));
    const desligadosComCheck = criteriosAtivos
      .filter((c) => ocultos.has(c.id) && video.itemId && video.checks[c.id])
      .map((c) => ({ criterio: c.id, estado: "nao_aplicavel" }));
    return [...visiveis, ...desligadosComCheck];
  }

  async function salvarEdicao(itensValidos) {
    await api.patch(`/captacao/${editando.id}/`, {
      cliente: clienteId,
      responsavel: responsavelId ? Number(responsavelId) : null,
      data_captacao: dataCaptacao,
      titulo: titulo.trim(),
      observacoes,
    });
    const mantidos = new Set(itensValidos.map((v) => v.itemId).filter(Boolean));
    const removidos = (editando.itens || []).filter((i) => !mantidos.has(i.id) && !i.conteudo);
    for (const item of removidos) await api.delete(`/captacao/itens/${item.id}/`);
    for (let i = 0; i < itensValidos.length; i++) {
      const video = itensValidos[i];
      const dados = { ordem: i, formato: video.formato || "video", checks: checksDoVideo(video) };
      if (video.itemId) {
        // Tema que já virou conteúdo (captação aprovada) não muda de nome.
        await api.patch(`/captacao/itens/${video.itemId}/`, video.conteudo ? dados : { ...dados, tema_video: video.tema_video });
      } else {
        await api.post("/captacao/itens/", { ...dados, sessao: editando.id, tema_video: video.tema_video });
      }
    }
  }

  async function salvar() {
    if (travada) {
      setErro("Encerre a captação antes de salvar.");
      return;
    }
    if (!clienteId || !dataCaptacao) {
      setErro("Selecione o cliente e a data da captação.");
      return;
    }
    if (!dataCompleta(dataCaptacao)) {
      setErro("Data da captação incompleta. Use DD/MM/AAAA.");
      return;
    }
    setSalvando(true);
    setErro("");
    setMensagem("");
    if (editando) {
      try {
        await salvarEdicao(videos.filter((v) => v.tema_video.trim()));
        limparFormulario();
        setMensagem("Captação atualizada.");
        carregarSessoes();
      } catch {
        setErro("Não foi possível salvar as alterações da captação.");
      } finally {
        setSalvando(false);
      }
      return;
    }
    try {
      const { data: sessao } = await api.post("/captacao/", {
        cliente: clienteId,
        responsavel: responsavelId ? Number(responsavelId) : user?.id,
        data_captacao: dataCaptacao,
        titulo: titulo.trim(),
        observacoes,
        ...(duracao !== null && { duracao_segundos: duracao }),
      });

      const itensValidos = videos.filter((v) => v.tema_video.trim());
      for (let i = 0; i < itensValidos.length; i++) {
        const video = itensValidos[i];
        await api.post("/captacao/itens/", {
          sessao: sessao.id,
          tema_video: video.tema_video,
          formato: video.formato || "video",
          ordem: i,
          checks: checksDoVideo(video),
        });
      }

      limparFormulario();
      setMensagem("Captação salva.");
      carregarSessoes();
    } catch {
      setErro("Não foi possível salvar a captação.");
    } finally {
      setSalvando(false);
    }
  }

  return (
    <>
      <div className="topbar">
        <div>
          <h2>Captações</h2>
          <p>Registre os vídeos captados, o checklist de cada um e o relatório da captação.</p>
        </div>
      </div>

      {travada && (
        <div className={`captacao-cronometro${pausada ? " pausado" : ""}`} role="timer" aria-label={pausada ? "Captação pausada" : "Captação em andamento"}>
          <span className="captacao-cronometro-ponto" aria-hidden="true" />
          <strong>{formatarCronometro(decorridoMs / 1000)}</strong>
          {pausada && <span className="captacao-cronometro-estado">Pausado</span>}
          <button type="button" className="captacao-cron-pausa" onClick={pausada ? continuarCaptacao : pausarCaptacao}>
            {pausada ? "Continuar" : "Pausar"}
          </button>
          <button type="button" onClick={encerrarCaptacao}>Encerrar captação</button>
        </div>
      )}
      {avisoSaida && travada && (
        <div className="error-banner" role="alert">Você está no meio de uma captação. Clique em "Encerrar captação" (canto superior direito) para poder sair desta tela.</div>
      )}
      {erro && <div className="error-banner">{erro}</div>}
      {mensagem && <div className="ok-banner" role="status">{mensagem}</div>}

      <div className="captacao-layout">
        <aside className="captacao-rail">
          <div className="captacao-rail-card">
            <h3>Critérios desta captação</h3>
            <p>Desmarque o que não se aplica nesta captação — a coluna some do checklist.{isAdmin ? " Passe o mouse num critério para renomear ou remover." : ""}</p>
            <div className="captacao-rail-list">
              {carregandoCriterios ? <p>Carregando critérios...</p> : criteriosAtivos.map((criterio) => (
                <div key={criterio.id} className={`captacao-rail-item${ocultos.has(criterio.id) ? "" : " active"}`}>
                  {editandoCriterio?.id === criterio.id ? (
                    <input
                      className="rail-input"
                      autoFocus
                      placeholder="Nome do critério"
                      value={editandoCriterio.label}
                      onChange={(e) => setEditandoCriterio((ed) => ({ ...ed, label: e.target.value }))}
                      onBlur={confirmarNomeCriterio}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") confirmarNomeCriterio();
                        if (e.key === "Escape") setEditandoCriterio(null);
                      }}
                      maxLength={40}
                    />
                  ) : (
                    <button
                      type="button"
                      className="rail-toggle"
                      onClick={() => alternarCriterio(criterio.id)}
                      aria-pressed={!ocultos.has(criterio.id)}
                      title={ocultos.has(criterio.id) ? "Ligar nesta captação" : "Desligar nesta captação"}
                    >
                      <span className="rail-check">{ocultos.has(criterio.id) ? "☐" : "☑"}</span>
                      <span className="rail-label">{criterio.nome}</span>
                    </button>
                  )}
                  {isAdmin && (
                    <>
                      <button
                        type="button"
                        className="rail-acao"
                        aria-label={`Renomear ${criterio.nome}`}
                        title="Renomear"
                        onClick={() => setEditandoCriterio({ id: criterio.id, label: criterio.nome })}
                      >
                        <IconeLapis tamanho={12} />
                      </button>
                      <button
                        type="button"
                        className="rail-acao"
                        aria-label={`Remover ${criterio.nome}`}
                        title="Remover da lista da equipe"
                        onClick={() => removerCriterio(criterio.id)}
                      >
                        ✕
                      </button>
                    </>
                  )}
                </div>
              ))}
            </div>
            <div className="rail-rodape">
              {isAdmin && <button type="button" className="link-btn" onClick={adicionarCriterio}>+ Adicionar critério</button>}
              {ocultos.size > 0 && (
                <button type="button" className="link-btn rail-restaurar" onClick={() => setOcultos(new Set())}>Mostrar todos</button>
              )}
              {isAdmin && criteriosRemovidos.length > 0 && (
                <button type="button" className="link-btn rail-restaurar" onClick={restaurarRemovidos}>
                  Restaurar removidos ({criteriosRemovidos.length})
                </button>
              )}
            </div>
            <p className="rail-nota">
              A lista é a mesma para toda a equipe{isAdmin ? " (só Admin renomeia, adiciona e remove)" : ""}. Desmarcar vale só para esta captação.
            </p>
          </div>
          <div className="captacao-rail-card muted">
            <h3>Resumo</h3>
            <p>{videos.filter((v) => v.tema_video.trim()).length} vídeo(s) preenchido(s)</p>
            <p>
              {progresso.aplicaveis
                ? `${progresso.concluidos} de ${progresso.aplicaveis} checks concluídos`
                : "Nenhum check ainda"}
            </p>
            <p>{clientes.length} cliente(s) carregado(s)</p>
          </div>
        </aside>

        <div className="captacao-main">
          {editando && (
            <div className="edicao-banner">
              <div>
                <strong>Editando a captação{editando.titulo && ` "${editando.titulo}"`} de {clientes.find((c) => c.id === editando.cliente)?.nome || `Cliente #${editando.cliente}`} · {formatarData(editando.data_captacao)}</strong>
                <span>
                  Feita por {nomeUsuario(usuarios.find((u) => u.id === editando.responsavel)) || "—"}. Corrija os temas, as caixinhas e o relatório e clique em "Salvar alterações".
                  {editando.status === "aprovada" && " Como já foi aprovada, os temas que estão na Fila de Edições não mudam de nome nem podem ser removidos."}
                </span>
              </div>
              <button type="button" className="btn-outline" onClick={limparFormulario}>Cancelar edição</button>
            </div>
          )}
          <div className="meta-card">
            <div className="meta-grid">
              <div className="meta-field">
                <label>Cliente</label>
                <select value={clienteId} onChange={(e) => setClienteId(e.target.value)}>
                  <option value="">Selecione o cliente</option>
                  {clientes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </select>
              </div>
              <div className="meta-field">
                <label>Responsável</label>
                <select
                  value={editando ? responsavelId : responsavelId || String(user?.id ?? "")}
                  onChange={(e) => setResponsavelId(e.target.value)}
                >
                  {editando && !responsavelId && <option value="">Sem responsável</option>}
                  {opcoesResponsavel.map((u) => <option key={u.id} value={u.id}>{nomeUsuario(u)}</option>)}
                </select>
              </div>
              <div className="meta-field">
                <label>Data da captação</label>
                <CampoData value={dataCaptacao} onChange={setDataCaptacao} />
              </div>
              <div className="meta-field">
                <label>Título da captação (opcional)</label>
                <input type="text" maxLength={120} placeholder="Ex: Cardápio de verão" value={titulo} onChange={(e) => setTitulo(e.target.value)} />
              </div>
              <div className="meta-field">
                <label>Quantidade de conteúdos</label>
                <input type="text" value={videos.filter((v) => v.tema_video.trim()).length} readOnly />
              </div>
            </div>
          </div>

          <div className="checklist-card">
            <div className="checklist-card-head">
              <h3>Checklist da captação</h3>
              {!editando && (
                <div className="captacao-gravacao">
                  {travada ? (
                    <span className="captacao-gravando-nota">{pausada ? "Pausado." : "Gravando…"} Encerre a captação para poder sair desta tela.</span>
                  ) : duracao !== null ? (
                    <>
                      <span className="captacao-duracao-chip">Duração: {formatarDuracao(duracao)}</span>
                      <button type="button" className="btn-iniciar-captacao" onClick={retomarCaptacao}>
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="6 4 20 12 6 20" /></svg>
                        Retomar de onde parou
                      </button>
                      <button type="button" className="link-btn" onClick={zerarCronometro}>Zerar</button>
                    </>
                  ) : (
                    <button type="button" className="btn-iniciar-captacao" onClick={iniciarCaptacao}>
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="6 4 20 12 6 20" /></svg>
                      Iniciar captação
                    </button>
                  )}
                </div>
              )}
            </div>
            <div className="checklist-hint">
              Clique na bolinha para alternar: <strong>vazio</strong> = pendente · <strong>✓</strong> = concluído ·{" "}
              <strong>—</strong> = não se aplica.
              <br />
              Os checks, os temas e o relatório são salvos junto com a captação.
            </div>
            <div className="checklist-table-wrap">
              <table className="checklist-table" style={{ minWidth: 260 + 150 + 34 + criteriosVisiveis.length * 110 }}>
                <thead>
                  <tr>
                    <th className="video-col">Tema do vídeo</th>
                    <th className="formato-col">Formato</th>
                    {criteriosVisiveis.map((c) => <th key={c.id} className="criterio-col">{nomeCriterio(c)}</th>)}
                    <th style={{ width: 34 }} />
                  </tr>
                </thead>
                <tbody>
                  {videos.map((v) => (
                    <tr key={v.id}>
                      <td>
                        <input
                          type="text"
                          className="video-name-input"
                          placeholder="Ex: Calabresa c/ Cheddar"
                          value={v.tema_video}
                          onChange={(e) => atualizarVideo(v.id, "tema_video", e.target.value)}
                          readOnly={!!v.conteudo}
                          title={v.conteudo ? "Este tema já está na Fila de Edições" : undefined}
                        />
                      </td>
                      <td>
                        <div className="formato-toggle" role="radiogroup" aria-label={`Formato de ${v.tema_video || "este tema"}`}>
                          {FORMATO_OPTIONS.map((f) => (
                            <button
                              key={f.value}
                              type="button"
                              role="radio"
                              aria-checked={(v.formato || "video") === f.value}
                              className={(v.formato || "video") === f.value ? `ativo ${f.value}` : ""}
                              onClick={() => atualizarVideo(v.id, "formato", f.value)}
                              disabled={!!v.conteudo}
                              title={v.conteudo ? "Tema já aprovado: o formato não muda mais" : f.value === "foto" ? "Foto não vai para a Fila de Edições" : "Vídeo vai para a Fila de Edições"}
                            >
                              {f.label}
                            </button>
                          ))}
                        </div>
                      </td>
                      {criteriosVisiveis.map((c) => (
                        <td key={c.id} style={{ textAlign: "center" }}>
                          <div
                            className={checkClass(estadoDe(v, c.id))}
                            role="button"
                            tabIndex={0}
                            title={ESTADO_LABEL[estadoDe(v, c.id)]}
                            aria-label={`${nomeCriterio(c)}: ${ESTADO_LABEL[estadoDe(v, c.id)]}`}
                            onClick={() => alternarCheck(v.id, c.id)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                alternarCheck(v.id, c.id);
                              }
                            }}
                          >
                            {checkIcon(estadoDe(v, c.id))}
                          </div>
                        </td>
                      ))}
                      <td>
                        <button
                          className="row-remove"
                          onClick={() => setVideos((vs) => vs.filter((x) => x.id !== v.id))}
                          disabled={!!v.conteudo}
                          title={v.conteudo ? "Já está na Fila de Edições" : "Remover vídeo"}
                        >
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <button
              className="add-row-btn"
              onClick={() => setVideos((vs) => [...vs, novoVideo()])}
              disabled={editando?.status === "aprovada"}
              title={editando?.status === "aprovada" ? "Captação já aprovada: novos temas não entrariam na Fila" : undefined}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></svg>
              Adicionar vídeo
            </button>
          </div>

          <div className="notes-card">
            <h3>Relatório da captação</h3>
            <p className="notes-ajuda">Como foi a gravação: imprevistos, combinados com o cliente e dicas para a próxima.</p>
            <textarea
              className="notes-textarea"
              placeholder="Ex: Gran Gateu veio com uma lasca quebrada no pote. Sempre tirar fotos dos pratos de cima..."
              value={observacoes}
              onChange={(e) => setObservacoes(e.target.value)}
            />
          </div>

          <div className="actions-row" style={{ marginBottom: 34 }}>
            <button className="btn-save" onClick={salvar} disabled={salvando} style={{ background: "#e4e4e7", color: "#131317", border: "none", padding: "12px 24px", borderRadius: 10, fontSize: 13.5, fontWeight: 600, cursor: "pointer" }}>
              {salvando ? "Salvando..." : editando ? "Salvar alterações" : "Salvar captação"}
            </button>
          </div>
        </div>
      </div>

      <h3 className="section-title">Captações</h3>
      <div className="sessao-barra">
        <div className="sessao-filtros" role="group" aria-label="Filtrar captações por status">
          {FILTROS_SESSAO.map((f) => (
            <button
              key={f.status}
              type="button"
              className={filtroStatus === f.status ? "ativo" : ""}
              aria-pressed={filtroStatus === f.status}
              onClick={() => trocarFiltro(f.status)}
            >
              {f.label}{filtroStatus === f.status ? ` (${totalSessoes})` : ""}
            </button>
          ))}
        </div>
        <input
          type="search"
          className="sessao-busca"
          placeholder="Pesquisar por tema do vídeo..."
          aria-label="Pesquisar captações por tema do vídeo"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
        />
      </div>
      {sessoes.length === 0 ? (
        <p className="empty-state">{busca.trim() ? "Nenhuma captação encontrada para essa pesquisa." : `Nenhuma captação ${FILTROS_SESSAO.find((f) => f.status === filtroStatus)?.label.toLowerCase()}.`}</p>
      ) : (
        sessoes.map((s) => {
          const itens = s.itens || [];
          const aberta = !!abertas[s.id];
          const alternar = () => setAbertas((a) => ({ ...a, [s.id]: !a[s.id] }));
          const { completos, total } = resumoSessao(itens);
          const pendencias = !!soPendencias[s.id];
          // Colunas = critérios que aparecem nos checks desta captação (na ordem da lista da equipe).
          const colunas = colunasDaSessao(itens, criterios);
          const nomeDe = (i, id) => (i.checks || []).find((c) => c.criterio === id)?.criterio_nome || colunas.find((c) => c.id === id)?.nome;
          const itensMostrados = pendencias ? itens.filter((i) => (i.checks || []).some((c) => c.estado === "pendente")) : itens;
          return (
            <div className={`sessao-card${aberta ? " aberta" : ""}`} key={s.id}>
              <div
                className="sessao-card-head"
                role="button"
                tabIndex={0}
                aria-expanded={aberta}
                aria-label={`${aberta ? "Recolher" : "Abrir"} a captação ${s.titulo || ""}`}
                onClick={alternar}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); alternar(); } }}
              >
                <div className="sessao-card-titulo">
                  <strong>{clientes.find((c) => c.id === s.cliente)?.nome || `Cliente #${s.cliente}`}{s.titulo && ` — ${s.titulo}`}</strong>
                  <span>
                    {formatarData(s.data_captacao)}
                    {s.duracao_segundos !== null && s.duracao_segundos !== undefined && ` · ${formatarDuracao(s.duracao_segundos)}`}
                    {" "}· {s.quantidade_conteudos} vídeo(s)
                    {total > 0 && ` · ${completos} de ${total} completos`}
                  </span>
                </div>
                <svg className="sessao-chevron" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9" /></svg>
              </div>
              <div className="sessao-acoes">
                <span className={`sessao-status ${s.status}`}>{STATUS_SESSAO[s.status] || s.status}</span>
                {s.status === "aprovada" ? (
                  <Link to="/conteudos/fila-edicao" className="sessao-link">Ver na Fila de Edições →</Link>
                ) : isAdmin ? (
                  <button
                    type="button"
                    className="sessao-aprovar"
                    onClick={() => aprovarSessao(s)}
                    disabled={aprovandoId === s.id || !itens.length}
                    title={itens.length ? "" : "Sem temas para enviar"}
                  >
                    {aprovandoId === s.id ? "Aprovando..." : "Aprovar e mandar pra fila"}
                  </button>
                ) : null}

                {isAdmin && (
                  <button
                    type="button"
                    className="sessao-editar"
                    onClick={() => abrirEdicao(s)}
                    disabled={editando?.id === s.id || emAndamento}
                    title={emAndamento ? "Salve ou limpe a captação em andamento antes de editar outra" : undefined}
                  >
                    <IconeLapis tamanho={12} />
                    {editando?.id === s.id ? "Editando..." : "Editar"}
                  </button>
                )}
                <button type="button" className="sessao-editar" onClick={() => exportarPdf(s)} disabled={gerandoPdfId === s.id} title="Baixar a captação em PDF">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></svg>
                  {gerandoPdfId === s.id ? "Gerando..." : "Exportar PDF"}
                </button>
              </div>
              {aberta && (
                <>
                  {s.observacoes && (
                    <div className="sessao-obs">
                      <button type="button" className="link-btn" onClick={() => setObsAbertas((o) => ({ ...o, [s.id]: !o[s.id] }))} aria-expanded={!!obsAbertas[s.id]}>
                        {obsAbertas[s.id] ? "Ocultar relatório" : "Ver relatório da captação"}
                      </button>
                      {obsAbertas[s.id] && <p>{s.observacoes}</p>}
                    </div>
                  )}
                  {itens.length > 0 && (
                    <>
                      <div className="sessao-ferramentas">
                        <label className="sessao-so-pendencias">
                          <input type="checkbox" checked={pendencias} onChange={() => setSoPendencias((p) => ({ ...p, [s.id]: !p[s.id] }))} />
                          Só vídeos com pendência
                        </label>
                        <span className="sessao-legenda">
                          <Bolinha estado="concluido" titulo="Concluído" /> Concluído
                          <Bolinha estado="nao_aplicavel" titulo="Não se aplica" /> Não se aplica
                          <Bolinha estado="pendente" titulo="Pendente" /> Pendente
                        </span>
                      </div>
                      {itensMostrados.length === 0 ? (
                        <p className="empty-state">Nenhum vídeo com pendência. 🎉</p>
                      ) : (
                        <div className="sessao-tabela-wrap">
                          <table className="sessao-tabela">
                            <thead>
                              <tr>
                                <th className="tema-col">Tema do vídeo</th>
                                {colunas.map((c) => <th key={c.id}>{c.nome}</th>)}
                              </tr>
                            </thead>
                            <tbody>
                              {itensMostrados.map((i) => (
                                <tr key={i.id}>
                                  <td className="tema-col">
                                    {i.tema_video}
                                    {i.formato === "foto" && <span className="selo-foto" title="Foto: não vai para a Fila de Edições">Foto</span>}
                                  </td>
                                  {colunas.map((c) => {
                                    const check = (i.checks || []).find((k) => k.criterio === c.id);
                                    const estado = check?.estado || "pendente";
                                    return (
                                      <td key={c.id}>
                                        <Bolinha estado={estado} titulo={`${nomeDe(i, c.id)}: ${ESTADO_LABEL[estado] || estado}`} />
                                      </td>
                                    );
                                  })}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </>
                  )}
                </>
              )}
            </div>
          );
        })
      )}
      {temMais && (
        <button type="button" className="btn-outline" onClick={carregarMaisSessoes} disabled={carregandoMais} style={{ marginBottom: 24 }}>
          {carregandoMais ? "Carregando..." : "Carregar mais"}
        </button>
      )}
    </>
  );
}
