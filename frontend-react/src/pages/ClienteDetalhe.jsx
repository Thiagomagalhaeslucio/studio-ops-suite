import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api, buscarTodos } from "../api/client";
import { CampoData, CampoHora, dataCompleta, horaCompleta } from "../components/CampoDataHora";
import ModalCliente from "../components/ModalCliente";
import { formatarMesAno } from "../utils/datas";
import CampoResponsavel from "../components/CampoResponsavel";
import GrupoOpcoes from "../components/GrupoOpcoes";
import InfoImportanteCard from "../components/InfoImportanteCard";
import RelatorioCliente from "../components/RelatorioCliente";
import { CANAIS, juntarCanais, lerCanais } from "../utils/veiculacao";
import { IconeLapis, IconeOlho } from "../components/Icones";
import EscolherCorCliente from "../components/EscolherCorCliente";
import ModalEditarConteudo, { STATUS_OPTIONS, TURNO_OPTIONS } from "../components/ModalEditarConteudo";
import { useAuth } from "../context/AuthContext";
import "./Clientes.css";
import "./ClienteDetalhe.css";

/*
  Migrado de frontend/src/pages/cliente-diegos-pizzaria.html.
  Sub-abas: Conteúdo (calendário) / Relatório (última captação) /
  Captações (histórico) / Informações Importantes (🔒 Admin).

  Os rótulos das tags do calendário foram ajustados do vocabulário do
  protótipo (Gravado/Não foi gravado/Editado/Pronto) para o vocabulário
  real do campo `status` do model Conteudo (Rascunho/Em aprovação/
  Ajuste/Aprovado) — os nomes antigos eram do fluxo de Captação, não de
  Conteúdo, e não existem como choices no backend.
*/

const STATUS_LABEL = { rascunho: "Rascunho", em_aprovacao: "Em aprovação", ajuste: "Ajuste", aprovado: "Aprovado", programado: "Programado" };
const DIAS_SEMANA = ["DOM", "SEG", "TER", "QUA", "QUI", "SEX", "SÁB"];
const FORMATO_OPTIONS = [
  { key: "", label: "Sem formato" },
  { key: "estatico", label: "Estático" },
  { key: "carrossel", label: "Carrossel" },
  { key: "reels", label: "Reels" },
  { key: "story", label: "Story" },
];
const FORMATO_LABEL = Object.fromEntries(FORMATO_OPTIONS.map((f) => [f.key, f.label]));

function gerarDiasDoMes(ano, mes) {
  const primeiroDia = new Date(ano, mes, 1);
  const ultimoDia = new Date(ano, mes + 1, 0);
  const dias = [];
  for (let i = 0; i < primeiroDia.getDay(); i++) dias.push(null);
  for (let d = 1; d <= ultimoDia.getDate(); d++) dias.push(d);
  return dias;
}

const PASSO_REPETICAO_DIAS = 7; // repetição semanal (altere aqui para outro intervalo)
const CONTEUDO_VAZIO = { tema: "", data_publicacao: "", hora_publicacao: "", formato: "", status: "rascunho", turno: "", responsavel: null, veiculacao: "", aviso: false, ir_para_fila: false, repetir: false, meses_repeticao: 1 };

function formatarData(d) {
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${mm}-${dd}`;
}

// Datas das repetições (sem incluir a data inicial), de PASSO em PASSO dias até `meses` meses depois.
function gerarDatasRepeticao(dataInicial, meses) {
  if (!dataInicial) return [];
  const inicio = new Date(`${dataInicial}T12:00:00`);
  const limite = new Date(inicio.getFullYear(), inicio.getMonth() + meses, inicio.getDate(), 12);
  const datas = [];
  let atual = inicio;
  while (true) {
    atual = new Date(atual.getFullYear(), atual.getMonth(), atual.getDate() + PASSO_REPETICAO_DIAS, 12);
    if (atual > limite) break;
    datas.push(formatarData(atual));
  }
  return datas;
}

export default function ClienteDetalhe() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [cliente, setCliente] = useState(null);
  const [aba, setAba] = useState("conteudo");
  const [conteudos, setConteudos] = useState([]);
  const [sessoes, setSessoes] = useState([]);
  const [sessaoAberta, setSessaoAberta] = useState(null);
  const [itemAdicionando, setItemAdicionando] = useState(null);
  const [pendenteCaptacao, setPendenteCaptacao] = useState(null); // {sessaoId, itemId, conteudoId}: criado e ainda não confirmado
  const [infos, setInfos] = useState([]);
  const [novaInfo, setNovaInfo] = useState({ titulo: "", texto: "" });
  const [novoConteudo, setNovoConteudo] = useState(CONTEUDO_VAZIO);
  const [modalConteudoAberto, setModalConteudoAberto] = useState(false);
  const [salvandoConteudo, setSalvandoConteudo] = useState(false);
  const criandoRef = useRef(false); // trava contra envio duplo (o `disabled` do botão só vale após re-render)
  const [mesAtual, setMesAtual] = useState(() => new Date());
  const [formatoFiltro, setFormatoFiltro] = useState("todos");
  const [conteudoEmEdicao, setConteudoEmEdicao] = useState(null);
  const [diaArrastando, setDiaArrastando] = useState(null);
  const [diaAlvo, setDiaAlvo] = useState(null);
  const [erro, setErro] = useState("");
  const [editandoCliente, setEditandoCliente] = useState(false);

  useEffect(() => {
    api.get(`/clientes/${id}/`).then(({ data }) => setCliente(data)).catch(() => setErro("Cliente não encontrado."));
  }, [id]);

  useEffect(() => {
    buscarTodos("/conteudos/", { cliente: id }).then(setConteudos).catch(() => {});
  }, [id]);

  useEffect(() => {
    if (aba !== "relatorio" && aba !== "captacoes") return;
    buscarTodos("/captacao/", { cliente: id }).then(setSessoes).catch(() => {});
  }, [id, aba]);

  useEffect(() => {
    if (aba !== "info" || user?.papel !== "admin") return;
    api.get("/clientes/informacoes-importantes/", { params: { cliente: id } })
      .then(({ data }) => setInfos(data.results ?? data))
      .catch(() => {});
  }, [id, aba, user]);

  const conteudosPorDia = useMemo(() => {
    const map = {};
    conteudos
      .filter((c) => formatoFiltro === "todos" || c.formato === formatoFiltro)
      .forEach((c) => {
        if (!c.data_publicacao) return;
        const d = new Date(`${c.data_publicacao}T12:00:00`);
        if (d.getFullYear() === mesAtual.getFullYear() && d.getMonth() === mesAtual.getMonth()) {
          const dia = d.getDate();
          if (!map[dia]) map[dia] = [];
          map[dia].push(c);
        }
      });
    return map;
  }, [conteudos, mesAtual, formatoFiltro]);

  async function moverConteudoParaDia(conteudoId, dia) {
    const conteudo = conteudos.find((c) => c.id === conteudoId);
    if (!conteudo) return;
    const novaData = formatarData(new Date(mesAtual.getFullYear(), mesAtual.getMonth(), dia, 12));
    if (conteudo.data_publicacao === novaData) return;
    const dataAnterior = conteudo.data_publicacao;
    setConteudos((items) => items.map((i) => (i.id === conteudoId ? { ...i, data_publicacao: novaData } : i)));
    try {
      await api.patch(`/conteudos/${conteudoId}/`, { data_publicacao: novaData });
    } catch {
      setErro("Não foi possível mover a atividade.");
      setConteudos((items) => items.map((i) => (i.id === conteudoId ? { ...i, data_publicacao: dataAnterior } : i)));
    }
  }

  const dias = useMemo(() => gerarDiasDoMes(mesAtual.getFullYear(), mesAtual.getMonth()), [mesAtual]);

  const abas = [
    { id: "conteudo", label: "Conteúdo" },
    { id: "relatorio", label: "Relatório" },
    { id: "captacoes", label: "Captações" },
    ...(user?.papel === "admin" ? [{ id: "info", label: "Informações Importantes" }] : []),
  ];

  async function salvarInfo() {
    if (!novaInfo.titulo.trim()) return;
    try {
      const { data } = await api.post("/clientes/informacoes-importantes/", {
        cliente: id,
        titulo: novaInfo.titulo,
        texto: novaInfo.texto,
      });
      setInfos((i) => [data, ...i]);
      setNovaInfo({ titulo: "", texto: "" });
    } catch {
      setErro("Não foi possível salvar a informação importante.");
    }
  }

  async function adicionarItemAoConteudo(sessaoId, itemId) {
    if (itemAdicionando) return;
    setItemAdicionando(itemId);
    setErro("");
    try {
      const { data: item } = await api.post(`/captacao/itens/${itemId}/adicionar-conteudo/`);
      setSessoes((lista) => lista.map((s) => (s.id === sessaoId
        ? { ...s, itens: s.itens.map((i) => (i.id === itemId ? { ...i, conteudo: item.conteudo } : i)) }
        : s)));
      const { data: conteudo } = await api.get(`/conteudos/${item.conteudo}/`);
      setConteudos((items) => [...items, conteudo]);
      setPendenteCaptacao({ sessaoId, itemId, conteudoId: conteudo.id });
      setConteudoEmEdicao(conteudo); // abre a edição para definir a data e o calendário mostrar
    } catch {
      setErro("Não foi possível adicionar o vídeo ao conteúdo.");
    } finally {
      setItemAdicionando(null);
    }
  }

  // Remove um conteúdo que ficou sem data (ex.: a edição foi interrompida) e libera o vídeo da captação.
  async function desfazerItemDoConteudo(sessaoId, itemId, conteudoId) {
    setErro("");
    try {
      await api.delete(`/conteudos/${conteudoId}/`);
      setConteudos((items) => items.filter((c) => c.id !== conteudoId));
      setSessoes((lista) => lista.map((s) => (s.id === sessaoId
        ? { ...s, itens: s.itens.map((i) => (i.id === itemId ? { ...i, conteudo: null } : i)) }
        : s)));
    } catch {
      setErro("Não foi possível desfazer a adição do vídeo.");
    }
  }

  // Cancelar a edição desfaz a adição: apaga o conteúdo criado e o vídeo volta a ficar disponível.
  async function fecharEdicao() {
    const p = pendenteCaptacao;
    setConteudoEmEdicao(null);
    if (!p || conteudoEmEdicao?.id !== p.conteudoId) return;
    setPendenteCaptacao(null);
    try {
      await api.delete(`/conteudos/${p.conteudoId}/`);
      setConteudos((items) => items.filter((i) => i.id !== p.conteudoId));
      setSessoes((lista) => lista.map((s) => (s.id === p.sessaoId
        ? { ...s, itens: s.itens.map((i) => (i.id === p.itemId ? { ...i, conteudo: null } : i)) }
        : s)));
    } catch {
      setErro("Não foi possível desfazer a adição do vídeo.");
    }
  }

  function abrirNovoConteudo() {
    setNovoConteudo(CONTEUDO_VAZIO);
    setErro("");
    setModalConteudoAberto(true);
  }

  function baixarPlanilha() {
    const cabecalho = ["tema", "status", "data_publicacao", "hora_publicacao", "formato", "veiculacao"];
    const linhas = conteudos.map((conteudo) => [
      conteudo.tema || "",
      STATUS_LABEL[conteudo.status] || conteudo.status || "",
      conteudo.data_publicacao || "",
      conteudo.hora_publicacao || "",
      conteudo.formato || "",
      conteudo.veiculacao || "",
    ]);
    const csv = [cabecalho, ...linhas]
      .map((linha) => linha.map((valor) => `"${String(valor).replace(/"/g, '""')}"`).join(";"))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${cliente.nome || "cliente"}-conteudos.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  async function salvarNovoConteudo() {
    if (!novoConteudo.tema.trim() || !novoConteudo.data_publicacao) {
      setErro("Informe o tema e a data de publicação do conteúdo.");
      return;
    }
    if (!dataCompleta(novoConteudo.data_publicacao) || !horaCompleta(novoConteudo.hora_publicacao)) {
      setErro("Data ou hora de publicação incompleta. Use DD/MM/AAAA e HH:MM (24h).");
      return;
    }

    if (criandoRef.current) return;
    criandoRef.current = true;
    setSalvandoConteudo(true);
    setErro("");
    try {
      const payload = {
        cliente: id,
        tema: novoConteudo.tema,
        status: novoConteudo.status,
        data_publicacao: novoConteudo.data_publicacao,
        hora_publicacao: novoConteudo.hora_publicacao || null,
        formato: novoConteudo.formato || "",
        turno: novoConteudo.turno || "",
        responsavel: novoConteudo.responsavel,
        veiculacao: novoConteudo.veiculacao,
        aviso: novoConteudo.aviso,
        ir_para_fila: novoConteudo.ir_para_fila,
      };
      const { data } = await api.post("/conteudos/", payload);
      let criados = [data];
      if (novoConteudo.repetir) {
        const datas = gerarDatasRepeticao(novoConteudo.data_publicacao, Number(novoConteudo.meses_repeticao));
        const resultados = await Promise.allSettled(datas.map((d) => api.post("/conteudos/", { ...payload, data_publicacao: d })));
        const ok = resultados.filter((r) => r.status === "fulfilled").map((r) => r.value.data);
        criados = [...criados, ...ok];
        if (ok.length < datas.length) setErro(`Atividade criada, mas apenas ${ok.length} de ${datas.length} repetições foram salvas.`);
      }
      setConteudos((items) => [...items, ...criados]);
      setMesAtual(new Date(`${novoConteudo.data_publicacao}T12:00:00`));
      setAba("conteudo");
      setModalConteudoAberto(false);
    } catch {
      setErro("Não foi possível salvar o conteúdo.");
    } finally {
      criandoRef.current = false;
      setSalvandoConteudo(false);
    }
  }

  if (erro && !cliente) return <p className="empty-state">{erro}</p>;
  if (!cliente) return <p className="empty-state">Carregando...</p>;

  const iniciais = cliente.nome?.slice(0, 2).toUpperCase();

  return (
    <>
      <div className="cliente-topo">
        <EscolherCorCliente
          cliente={cliente}
          iniciais={iniciais}
          onSalvar={async (cor) => {
            const { data } = await api.patch(`/clientes/${cliente.id}/`, { cor });
            setCliente((c) => ({ ...c, cor: data.cor }));
          }}
        />
        <div className="cliente-topo-texto">
          <span className="cliente-topo-rotulo">Cliente</span>
          <h1>{cliente.nome}</h1>
          <div className="cliente-topo-meta">
            <span className={cliente.status === "inativo" ? "badge-inativo" : "badge-ativo"}>
              {cliente.status === "inativo" ? "Inativo" : "Ativo"}
            </span>
            {cliente.segmento && <span className="cliente-topo-chip">{cliente.segmento}</span>}
            {(cliente.cidade || cliente.estado) && (
              <span className="cliente-topo-info">{[cliente.cidade, cliente.estado].filter(Boolean).join(" / ")}</span>
            )}
            {cliente.apelido && <span className="cliente-topo-info">{cliente.apelido}</span>}
          </div>
        </div>
        <div className="cliente-topo-acoes">
          <button className="btn-secondary btn-icone" type="button" onClick={() => setEditandoCliente(true)}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></svg>
            Editar cliente
          </button>
          <button className="btn-secondary btn-icone" type="button" onClick={baixarPlanilha}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></svg>
            Baixar planilha
          </button>
          <button className="btn-primary" type="button" onClick={abrirNovoConteudo}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></svg>
            Novo conteúdo
          </button>
        </div>
      </div>

      <div className="tabs-row">
        {abas.map((a) => (
          <button key={a.id} className={`tab-link${aba === a.id ? " active" : ""}`} onClick={() => setAba(a.id)}>
            {a.label}
          </button>
        ))}
      </div>

      {erro && <p className="empty-state" role="alert" style={{ color: "#e5484d" }}>{erro}</p>}

      {aba === "conteudo" && (
        <>
          <div className="cal-toolbar">
            <div className="month-nav">
              <button onClick={() => setMesAtual((m) => new Date(m.getFullYear(), m.getMonth() - 1, 1))} aria-label="Mês anterior">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6" /></svg>
              </button>
              {formatarMesAno(mesAtual)}
              <button onClick={() => setMesAtual((m) => new Date(m.getFullYear(), m.getMonth() + 1, 1))} aria-label="Próximo mês">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6" /></svg>
              </button>
            </div>
            <div className="legend-inline">
              {Object.entries(STATUS_LABEL).map(([key, label]) => (
                <span className="item" key={key}>
                  <i className={`swatch tag-${key}`} style={{ background: "currentColor" }} />
                  {label}
                </span>
              ))}
            </div>
            <select
              className="formato-filtro"
              value={formatoFiltro}
              onChange={(e) => setFormatoFiltro(e.target.value)}
              aria-label="Filtrar por tipo de conteúdo"
            >
              <option value="todos">Todos os tipos</option>
              {FORMATO_OPTIONS.filter((f) => f.key).map((f) => (
                <option key={f.key} value={f.key}>{f.label}</option>
              ))}
            </select>
          </div>

          <div className="calendar">
            <div className="cal-head-row">
              {DIAS_SEMANA.map((d) => <div key={d}>{d}</div>)}
            </div>
            <div className="cal-body">
              {dias.map((dia, idx) => {
                const itens = dia ? (conteudosPorDia[dia] || []) : [];
                return (
                  <div
                    className={`cal-cell${diaArrastando === dia && dia ? " dragging" : ""}${diaAlvo === dia && dia ? " drop-target" : ""}`}
                    key={idx}
                    onDragOver={(e) => { if (dia && diaArrastando) { e.preventDefault(); setDiaAlvo(dia); } }}
                    onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDiaAlvo(null); }}
                    onDrop={(e) => {
                      e.preventDefault();
                      const conteudoId = Number(e.dataTransfer.getData("text/plain"));
                      setDiaArrastando(null);
                      setDiaAlvo(null);
                      if (dia && conteudoId) moverConteudoParaDia(conteudoId, dia);
                    }}
                  >
                    {dia && <div className="day-num">{dia}</div>}
                    {itens.map((conteudo) => (
                      <div
                        key={conteudo.id}
                        className={`day-content${conteudo.aviso ? " card-aviso" : ""}`}
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.effectAllowed = "move";
                          e.dataTransfer.setData("text/plain", String(conteudo.id));
                          setDiaArrastando(dia);
                        }}
                        onDragEnd={() => { setDiaArrastando(null); setDiaAlvo(null); }}
                      >
                        <button
                          className="day-edit-button"
                          type="button"
                          aria-label="Editar conteúdo"
                          onClick={() => {
                            setConteudoEmEdicao(conteudo);
                          }}
                        >
                          <IconeLapis tamanho={12} />
                        </button>
                        <span className="tag-label" title={conteudo.tema}>{conteudo.tema}</span>
                              {(conteudo.hora_publicacao || conteudo.turno) && (
        <div className="tag-time">
          {conteudo.hora_publicacao ? conteudo.hora_publicacao.slice(0, 5) : ""}
          {conteudo.turno === "almoco" && " 🍽"}
          {conteudo.turno === "janta" && " 🌙"}
        </div>
      )}
                        <div className="tag-row">
                          {conteudo.aviso && <span className="tag tag-aviso">⚠ AVISO</span>}
                          <span className={`tag tag-${conteudo.status}`}>{STATUS_LABEL[conteudo.status] || conteudo.status}</span>
                          {conteudo.formato && (
                            <span className="tag tag-formato">{FORMATO_LABEL[conteudo.formato] || conteudo.formato}</span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}

      {aba === "relatorio" && <RelatorioCliente clienteId={id} conteudos={conteudos} sessoes={sessoes} />}

      {aba === "captacoes" && (
        sessoes.length === 0 ? (
          <p className="empty-state">Nenhuma captação registrada para este cliente ainda.</p>
        ) : (
          <div>
            {sessoes.map((s) => (
              <div className="captacao-bloco" key={s.id}>
                <div className="captacao-row">
                  <div>
                    <div className="data">{s.titulo ? `${s.titulo} · ` : ""}{new Date(`${s.data_captacao}T12:00:00`).toLocaleDateString("pt-BR")}</div>
                    <div className="meta">{s.observacoes || "Sem relatório"}</div>
                  </div>
                  <div className="captacao-acoes">
                    <span className="meta">{s.quantidade_conteudos} vídeo(s)</span>
                    <button
                      type="button"
                      className="btn-olho"
                      title="Ver vídeos desta captação"
                      aria-label="Ver vídeos desta captação"
                      aria-expanded={sessaoAberta === s.id}
                      onClick={() => setSessaoAberta((atual) => (atual === s.id ? null : s.id))}
                    >
                      <IconeOlho />
                    </button>
                  </div>
                </div>
                {sessaoAberta === s.id && (
                  <ul className="captacao-videos">
                    {(s.itens || []).length === 0 && <li className="meta">Nenhum vídeo cadastrado nesta captação.</li>}
                    {(s.itens || []).map((i) => (
                      <li key={i.id}>
                        <span className="captacao-video-titulo">{i.tema_video}</span>
                        {i.conteudo ? (() => {
                          const vinculado = conteudos.find((c) => c.id === i.conteudo);
                          if (!vinculado) return <span className="meta">Carregando...</span>;
                          if (vinculado.data_publicacao) {
                            return (
                              <button type="button" className="btn-add-conteudo btn-no-conteudo" title="Abrir o conteúdo" onClick={() => setConteudoEmEdicao(vinculado)}>
                                ✓ No conteúdo
                              </button>
                            );
                          }
                          return (
                            <span className="captacao-sem-data">
                              <span className="meta">Sem data, não aparece no calendário</span>
                              <button type="button" className="btn-add-conteudo" onClick={() => setConteudoEmEdicao(vinculado)}>Definir data</button>
                              <button type="button" className="btn-add-conteudo" onClick={() => desfazerItemDoConteudo(s.id, i.id, vinculado.id)}>Desfazer</button>
                            </span>
                          );
                        })() : (
                          <button
                            type="button"
                            className="btn-add-conteudo"
                            disabled={itemAdicionando === i.id}
                            onClick={() => adicionarItemAoConteudo(s.id, i.id)}
                          >
                            {itemAdicionando === i.id ? "Adicionando..." : "Adicionar ao conteúdo"}
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        )
      )}

      {aba === "info" && user?.papel === "admin" && (
        <>
          <div className="add-info-form">
            <input
              type="text"
              placeholder="Título (ex: Regra do Cliente)"
              value={novaInfo.titulo}
              onChange={(e) => setNovaInfo((f) => ({ ...f, titulo: e.target.value }))}
            />
            <textarea
              placeholder="Descreva a informação importante..."
              value={novaInfo.texto}
              onChange={(e) => setNovaInfo((f) => ({ ...f, texto: e.target.value }))}
            />
            <button className="btn-primary" style={{ alignSelf: "flex-start" }} onClick={salvarInfo}>Adicionar</button>
          </div>
          <div className="info-list">
            {infos.length === 0 ? (
              <p className="empty-state">Nenhuma informação importante registrada.</p>
            ) : (
              infos.map((i) => (
                <InfoImportanteCard
                  key={i.id}
                  info={i}
                  onAtualizada={(info) => setInfos((lista) => lista.map((x) => (x.id === info.id ? info : x)))}
                  onApagada={(infoId) => setInfos((lista) => lista.filter((x) => x.id !== infoId))}
                />
              ))
            )}
          </div>
        </>
      )}

      {modalConteudoAberto && (
        <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) setModalConteudoAberto(false); }}>
          <div className="modal-box modal-box-small">
            <div className="modal-header">
              <h3>Novo conteúdo para {cliente.nome}</h3>
              <button className="modal-close" aria-label="Fechar" onClick={() => setModalConteudoAberto(false)}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
              </button>
            </div>
            <div className="modal-body">
              <div className="form-grid">
                <div className="form-field full">
                  <label>Tema*</label>
                  <input type="text" value={novoConteudo.tema} onChange={(e) => setNovoConteudo((f) => ({ ...f, tema: e.target.value }))} placeholder="Ex: Bastidores do salão" />
                </div>
                <div className="form-field">
                  <label>Data de publicação*</label>
                  <CampoData value={novoConteudo.data_publicacao} onChange={(v) => setNovoConteudo((f) => ({ ...f, data_publicacao: v }))} />
                </div>
                <div className="form-field">
                  <label>Hora de publicação</label>
                  <CampoHora value={novoConteudo.hora_publicacao} onChange={(v) => setNovoConteudo((f) => ({ ...f, hora_publicacao: v }))} />
                </div>
                <div className="form-field full">
                  <label>Status</label>
                  <GrupoOpcoes rotulo="Status" opcoes={STATUS_OPTIONS} valor={novoConteudo.status} onChange={(v) => setNovoConteudo((f) => ({ ...f, status: v }))} />
                </div>
                <div className="form-field full">
                  <label>Formato</label>
                  <GrupoOpcoes rotulo="Formato" opcoes={FORMATO_OPTIONS} valor={novoConteudo.formato} onChange={(v) => setNovoConteudo((f) => ({ ...f, formato: v }))} />
                </div>
                <div className="form-field full">
                  <label>Onde vai ser publicado</label>
                  <GrupoOpcoes multiplo rotulo="Veiculação" opcoes={CANAIS} valor={lerCanais(novoConteudo.veiculacao)} onChange={(v) => setNovoConteudo((f) => ({ ...f, veiculacao: juntarCanais(v) }))} />
                </div>
                <div className="form-field full">
                  <label>Turno</label>
                  <GrupoOpcoes rotulo="Turno" opcoes={TURNO_OPTIONS} valor={novoConteudo.turno} onChange={(v) => setNovoConteudo((f) => ({ ...f, turno: v }))} />
                </div>
                <div className="form-field full">
                  <label>Responsável</label>
                  <CampoResponsavel value={novoConteudo.responsavel} onChange={(v) => setNovoConteudo((f) => ({ ...f, responsavel: v }))} />
                </div>
                <div className="form-field full">
                  <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                    <input
                      type="checkbox"
                      checked={novoConteudo.aviso}
                      onChange={(e) => setNovoConteudo((f) => ({ ...f, aviso: e.target.checked }))}
                    />
                    <span className="tag tag-aviso">⚠ AVISO</span> Destacar para toda a equipe (ex.: "Loja não abre")
                  </label>
                </div>
                <div className="form-field full">
                  <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                    <input
                      type="checkbox"
                      checked={novoConteudo.ir_para_fila}
                      onChange={(e) => setNovoConteudo((f) => ({ ...f, ir_para_fila: e.target.checked }))}
                    />
                    Ir para a fila de edição
                  </label>
                </div>
                <div className="form-field full">
                  <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                    <input
                      type="checkbox"
                      checked={novoConteudo.repetir}
                      onChange={(e) => setNovoConteudo((f) => ({ ...f, repetir: e.target.checked }))}
                    />
                    Repetir esta atividade semanalmente
                  </label>
                  {novoConteudo.repetir && (
                    <>
                      <select
                        style={{ marginTop: 8 }}
                        value={novoConteudo.meses_repeticao}
                        onChange={(e) => setNovoConteudo((f) => ({ ...f, meses_repeticao: Number(e.target.value) }))}
                      >
                        <option value={1}>Durante 1 mês</option>
                        <option value={2}>Durante 2 meses</option>
                      </select>
                      <small style={{ display: "block", marginTop: 6, color: "var(--text-secondary)" }}>
                        {novoConteudo.data_publicacao
                          ? `Serão criadas ${gerarDatasRepeticao(novoConteudo.data_publicacao, Number(novoConteudo.meses_repeticao)).length} atividades adicionais além desta.`
                          : "Escolha a data de publicação para ver quantas atividades serão criadas."}
                      </small>
                    </>
                  )}
                </div>
              </div>
            </div>
            {erro && <p role="alert" style={{ color: "#e5484d", fontSize: 12.5, margin: "0 24px 12px" }}>{erro}</p>}
            <div className="modal-footer">
              <button className="btn-save" type="button" onClick={() => setModalConteudoAberto(false)} style={{ background: "transparent", color: "var(--text-secondary)", border: "1px solid var(--border)" }}>
                Cancelar
              </button>
              <button className="btn-save" type="button" onClick={salvarNovoConteudo} disabled={salvandoConteudo}>
                {salvandoConteudo ? "Salvando..." : "Criar conteúdo"}
              </button>
            </div>
          </div>
        </div>
      )}

      {editandoCliente && (
        <ModalCliente
          cliente={cliente}
          onFechar={() => setEditandoCliente(false)}
          onSalvo={(salvo, { fechar }) => {
            setCliente(salvo);
            if (fechar) setEditandoCliente(false);
          }}
          onExcluido={() => navigate("/clientes")}
        />
      )}

      {conteudoEmEdicao && (
        <ModalEditarConteudo
          conteudo={conteudoEmEdicao}
          onFechar={fecharEdicao}
          onSalvo={(atualizado) => {
            setPendenteCaptacao(null);
            setConteudos((items) => items.map((i) => (i.id === atualizado.id ? atualizado : i)));
            setConteudoEmEdicao(null);
          }}
          onApagado={(apagadoId) => {
            setPendenteCaptacao(null);
            setSessoes((lista) => lista.map((s) => ({ ...s, itens: (s.itens || []).map((i) => (i.conteudo === apagadoId ? { ...i, conteudo: null } : i)) })));
            setConteudos((items) => items.filter((i) => i.id !== apagadoId));
            setConteudoEmEdicao(null);
          }}
        />
      )}

    </>
  );
}