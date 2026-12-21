import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api, buscarTodos, buscarClientes } from "../api/client";
import { nomeUsuario, useUsuarios } from "../components/CampoResponsavel";
import AvatarCliente from "../components/AvatarCliente";
import ModalEditarConteudo from "../components/ModalEditarConteudo";
import { formatarMesAno } from "../utils/datas";
import { CANAIS, lerCanais, nomesCanais } from "../utils/veiculacao";

/*
  Regra (12/10/2026): a data de publicação passou → "Expirado" (era pro dia
  13, no dia 14 já aparece expirado). 14 dias depois da data (25/10/2026, antes
  era 1 mês), some da Tabela e do Kanban: nem é baixado do servidor (filtro
  `recentes_desde`), para a tela pesar menos. Continua no banco, no Calendário
  e nos relatórios; dá pra ver marcando "Mostrar antigos".
*/
const DIAS_ATE_SUMIR = 14;
const isoLocal = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const hojeISO = () => isoLocal(new Date());
function limiteAntigosISO() {
  const d = new Date();
  d.setDate(d.getDate() - DIAS_ATE_SUMIR);
  return isoLocal(d);
}
const estaExpirado = (c) => !!c.data_publicacao && c.data_publicacao < hojeISO();
import "./Conteudos.css";

/*
  Migrado de frontend/src/pages/conteudos.html — visão unificada.
  O protótipo tinha 4 sub-views (Kanban / Tabela / Calendário / Painel de
  Agendamentos). Aqui entram Kanban, Tabela e Calendário, todos consumindo
  GET /api/conteudos/; o Painel de Agendamentos ainda não tem um recorte de
  dados claro no backend. Clicar num conteúdo (em qualquer visão) abre o
  mesmo modal de edição do calendário do cliente.
*/

const COLUNAS = [
  { key: "rascunho", label: "Rascunho", color: "var(--gray-dot)" },
  { key: "em_aprovacao", label: "Em aprovação", color: "var(--orange)" },
  { key: "ajuste", label: "Ajuste", color: "var(--blue)" },
  { key: "aprovado", label: "Aprovado", color: "var(--green)" },
  { key: "programado", label: "Programado", color: "var(--purple-soft)" },
];

const DIAS_SEMANA = ["DOM", "SEG", "TER", "QUA", "QUI", "SEX", "SÁB"];

const FORMATO_OPTIONS = [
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

export default function Conteudos() {
  // O aviso de conteúdos atrasados chega por /conteudos?view=agendamentos: abre direto no painel, com os atrasados à mostra.
  const [searchParams] = useSearchParams();
  const veioDoAvisoDeAtraso = searchParams.get("view") === "agendamentos";
  const [view, setView] = useState(veioDoAvisoDeAtraso ? "agendamentos" : "kanban");
  const [conteudos, setConteudos] = useState([]);
  const [clientesMap, setClientesMap] = useState({});
  const [coresMap, setCoresMap] = useState({}); // cor escolhida de cada cliente (vazio = automática)
  const nomeCliente = (id) => clientesMap[id] || `Cliente #${id}`;
  // Nome do cliente com o avatar das iniciais ao lado.
  const clienteComAvatar = (id, tamanho) => (
    <span className="cliente-com-avatar">
      <AvatarCliente id={id} nome={nomeCliente(id)} cor={coresMap[id]} tamanho={tamanho} />
      <span>{nomeCliente(id)}</span>
    </span>
  );
  const [carregando, setCarregando] = useState(true);
  const [mesAtual, setMesAtual] = useState(() => new Date());
  const [busca, setBusca] = useState("");
  const [statusFiltro, setStatusFiltro] = useState("todos");
  const [clienteFiltro, setClienteFiltro] = useState("todos");
  const [responsavelFiltro, setResponsavelFiltro] = useState("todos");
  const [redeFiltro, setRedeFiltro] = useState("todas");
  const [mostrarAntigos, setMostrarAntigos] = useState(false);
  const [atrasadosAbertos, setAtrasadosAbertos] = useState(veioDoAvisoDeAtraso);
  const usuarios = useUsuarios();
  const nomePorUsuario = useMemo(() => Object.fromEntries(usuarios.map((u) => [u.id, nomeUsuario(u)])), [usuarios]);
  const [formatoFiltro, setFormatoFiltro] = useState("todos");
  const [versaoBusca, setVersaoBusca] = useState(0); // incrementar refaz o GET (botão "Atualizar")
  const [conteudoEmEdicao, setConteudoEmEdicao] = useState(null);

  // Um clique: grava a entrega de hoje no conteúdo (sem abrir o modal de edição).
  async function marcarEntregue(conteudo, e) {
    e.stopPropagation();
    try {
      const { data } = await api.patch(`/conteudos/${conteudo.id}/`, { data_entrega: hojeISO() });
      setConteudos((lista) => lista.map((c) => (c.id === conteudo.id ? { ...c, ...data } : c)));
    } catch {
      window.alert("Não foi possível marcar como entregue.");
    }
  }
  const botaoEntregue = (c) =>
    c.data_entrega ? (
      <span className="entregue-ok" title="Data de entrega registrada">✓ Entregue {new Date(`${c.data_entrega}T12:00:00`).toLocaleDateString("pt-BR")}</span>
    ) : (
      <button type="button" className="btn-entregue" onClick={(e) => marcarEntregue(c, e)} onKeyDown={(e) => e.stopPropagation()}>✓ Marcar entregue</button>
    );

  // Props pra tornar um card/linha clicável (abre o modal de edição), inclusive pelo teclado.
  function abreEdicao(conteudo) {
    return {
      role: "button",
      tabIndex: 0,
      onClick: () => setConteudoEmEdicao(conteudo),
      onKeyDown: (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          setConteudoEmEdicao(conteudo);
        }
      },
    };
  }

  useEffect(() => {
    const params = {};
    if (busca) params.search = busca;
    if (statusFiltro !== "todos") params.status = statusFiltro;
    if (clienteFiltro !== "todos") params.cliente = clienteFiltro;
    if (responsavelFiltro !== "todos") params.responsavel = responsavelFiltro;
    if (formatoFiltro !== "todos") params.formato = formatoFiltro;
    // O Calendário só mostra um mês: pede só ele (Kanban e Tabela precisam dos sem data também).
    if (view === "calendario") {
      const ano = mesAtual.getFullYear();
      const mes = mesAtual.getMonth();
      params.publicado_desde = isoLocal(new Date(ano, mes, 1));
      params.publicado_ate = isoLocal(new Date(ano, mes + 1, 0));
    }

    // Tabela e Kanban não baixam o que expirou há mais de 14 dias (a menos que marque "Mostrar antigos").
    if ((view === "kanban" || view === "tabela") && !mostrarAntigos) params.recentes_desde = limiteAntigosISO();

    buscarTodos("/conteudos/", params).then(setConteudos).catch(() => {}).finally(() => setCarregando(false));
    buscarClientes().then((clientes) => {
      const map = {};
      const cores = {};
      clientes.forEach((c) => { map[c.id] = c.nome; cores[c.id] = c.cor; });
      setClientesMap(map);
      setCoresMap(cores);
    }).catch(() => {});
  }, [busca, statusFiltro, clienteFiltro, formatoFiltro, responsavelFiltro, versaoBusca, view, mesAtual, mostrarAntigos]);

  const visiveis = useMemo(
    () => (redeFiltro === "todas" ? conteudos : conteudos.filter((c) => lerCanais(c.veiculacao).includes(redeFiltro))),
    [conteudos, redeFiltro],
  );
  // Tabela e Kanban já vêm sem o que passou de 14 dias da data (o Calendário mostra tudo, mês a mês).
  const recentes = visiveis;
  const linhasTabela = recentes;

  const porColuna = useMemo(() => {
    const map = Object.fromEntries(COLUNAS.map((c) => [c.key, []]));
    recentes.forEach((c) => { if (map[c.status]) map[c.status].push(c); });
    return map;
  }, [recentes]);

  const conteudosPorDia = useMemo(() => {
    const map = {};
    visiveis.forEach((c) => {
      if (!c.data_publicacao) return;
      const d = new Date(`${c.data_publicacao}T12:00:00`);
      if (d.getFullYear() === mesAtual.getFullYear() && d.getMonth() === mesAtual.getMonth()) {
        const dia = d.getDate();
        if (!map[dia]) map[dia] = [];
        map[dia].push(c);
      }
    });
    return map;
  }, [visiveis, mesAtual]);

  // Painel de Agendamentos: o que ainda vai ser publicado. Próximos 7 dias agrupados por dia, o resto em "Mais para frente";
  // atrasados (data passou e não foi aprovado) ficam num aviso recolhível pra não empurrar o que vem pela frente.
  const agendamentos = useMemo(() => {
    const hoje = hojeISO();
    const limite = isoLocal(new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate() + 7));
    const ordem = (a, b) => `${a.data_publicacao} ${a.hora_publicacao || ""}`.localeCompare(`${b.data_publicacao} ${b.hora_publicacao || ""}`);
    const comData = visiveis.filter((c) => c.data_publicacao).sort(ordem);
    const dias = {};
    comData.filter((c) => c.data_publicacao >= hoje && c.data_publicacao <= limite).forEach((c) => {
      (dias[c.data_publicacao] = dias[c.data_publicacao] || []).push(c);
    });
    return {
      atrasados: comData.filter((c) => c.data_publicacao < hoje && c.status !== "aprovado" && c.status !== "programado"),
      porDia: Object.entries(dias),
      depois: comData.filter((c) => c.data_publicacao > limite),
    };
  }, [visiveis]);

  function tituloDia(iso) {
    const d = new Date(`${iso}T12:00:00`);
    const hoje = new Date();
    const dif = Math.round((d - new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate(), 12)) / 86400000);
    const data = d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
    if (dif === 0) return `Hoje · ${data}`;
    if (dif === 1) return `Amanhã · ${data}`;
    return `${d.toLocaleDateString("pt-BR", { weekday: "long" })} · ${data}`.replace(/^./, (l) => l.toUpperCase());
  }

  function itemAgendamento(c, mostrarData) {
    const status = COLUNAS.find((col) => col.key === c.status);
    const redes = nomesCanais(c.veiculacao);
    return (
      <div className="agend-item" key={c.id} {...abreEdicao(c)}>
        <div className="agend-quando">
          <strong>{c.hora_publicacao ? c.hora_publicacao.slice(0, 5) : "—"}</strong>
          <span>{mostrarData ? new Date(`${c.data_publicacao}T12:00:00`).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }) : c.turno === "almoco" ? "🍽 almoço" : c.turno === "janta" ? "🌙 janta" : "sem turno"}</span>
        </div>
        <div className="agend-corpo">
          <div className="agend-titulo">
            {c.aviso && <span className="tag tag-aviso">⚠ AVISO</span>}
            <strong>{c.tema}</strong>
          </div>
          <span className="agend-cliente">{clienteComAvatar(c.cliente, 20)}</span>
        </div>
        <div className="agend-chips">
          {FORMATO_LABEL[c.formato] && <span className="agend-chip">{FORMATO_LABEL[c.formato]}</span>}
          {redes && <span className="agend-chip">{redes}</span>}
          {c.responsavel && nomePorUsuario[c.responsavel] && <span className="agend-chip">👤 {nomePorUsuario[c.responsavel]}</span>}
          {status && <span className="agend-chip agend-status" style={{ color: status.color, background: `color-mix(in srgb, ${status.color} 18%, transparent)` }}>{status.label}</span>}
          {botaoEntregue(c)}
        </div>
      </div>
    );
  }

  const dias = useMemo(() => gerarDiasDoMes(mesAtual.getFullYear(), mesAtual.getMonth()), [mesAtual]);

  return (
    <>
      <div className="topbar">
        <div>
          <h2>Conteúdos</h2>
          <p>Visão unificada de todas as peças em produção e aprovação.</p>
        </div>
        <Link to="fila-edicao" className="btn-outline btn-link">Fila de Edições →</Link>
      </div>

      <div className="content-toolbar">
        <div className="content-search">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" /></svg>
          <input type="text" placeholder="Buscar tema/cliente" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </div>
        <div className="content-filters">
          <select value={statusFiltro} onChange={(e) => setStatusFiltro(e.target.value)}>
            <option value="todos">Todos os status</option>
            {COLUNAS.map((col) => <option key={col.key} value={col.key}>{col.label}</option>)}
          </select>
          <select value={formatoFiltro} onChange={(e) => setFormatoFiltro(e.target.value)} aria-label="Filtrar por tipo de conteúdo">
            <option value="todos">Todos os tipos</option>
            {FORMATO_OPTIONS.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
          </select>
          <select value={clienteFiltro} onChange={(e) => setClienteFiltro(e.target.value)}>
            <option value="todos">Todos os clientes</option>
            {Object.entries(clientesMap).map(([id, nome]) => <option key={id} value={id}>{nome}</option>)}
          </select>
          <select value={redeFiltro} onChange={(e) => setRedeFiltro(e.target.value)} aria-label="Filtrar por rede">
            <option value="todas">Todas as redes</option>
            {CANAIS.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
          </select>
          <select value={responsavelFiltro} onChange={(e) => setResponsavelFiltro(e.target.value)} aria-label="Filtrar por responsável">
            <option value="todos">Todos os responsáveis</option>
            {usuarios.map((u) => <option key={u.id} value={u.id}>{nomeUsuario(u)}</option>)}
          </select>
        </div>
      </div>

      <div className="view-tabs">
        <button className={`view-tab${view === "kanban" ? " active" : ""}`} onClick={() => setView("kanban")}>Kanban</button>
        <button className={`view-tab${view === "tabela" ? " active" : ""}`} onClick={() => setView("tabela")}>Tabela</button>
        <button className={`view-tab${view === "calendario" ? " active" : ""}`} onClick={() => setView("calendario")}>Calendário</button>
        <button className={`view-tab${view === "agendamentos" ? " active" : ""}`} onClick={() => setView("agendamentos")}>Agendamentos</button>
      </div>
      {(view === "kanban" || view === "tabela") && (
        <label className="tabela-opcao">
          <input type="checkbox" checked={mostrarAntigos} onChange={(e) => setMostrarAntigos(e.target.checked)} />
          Mostrar antigos — publicados há mais de {DIAS_ATE_SUMIR} dias
        </label>
      )}

      {carregando ? (
        <p className="empty-state">Carregando...</p>
      ) : visiveis.length === 0 && view !== "calendario" ? (
        <p className="empty-state">Nenhum conteúdo cadastrado ainda.</p>
      ) : view === "kanban" ? (
        <div className="kanban-board">
          {COLUNAS.map((col) => (
            <div key={col.key}>
              <div className="kanban-col-head">
                <span className="dot" style={{ background: col.color }} />
                {col.label}
                <span className="count">{porColuna[col.key].length}</span>
              </div>
              <div className={`kanban-col-body${porColuna[col.key].length === 0 ? " empty" : ""}`}>
                {porColuna[col.key].length === 0 ? (
                  "Sem conteúdos"
                ) : (
                  porColuna[col.key].map((c) => (
                    <div className={`kanban-card editavel${c.aviso ? " card-aviso" : ""}`} key={c.id} {...abreEdicao(c)}>
                      <Link to={`/clientes/${c.cliente}`} className="client-label" onClick={(e) => e.stopPropagation()}>
                        {clienteComAvatar(c.cliente, 22)}
                      </Link>
                      <div className="card-title">{c.tema}</div>
                      <div className="tag-row">
                        {c.aviso && <span className="tag tag-aviso">⚠ AVISO</span>}
                        {[
                          FORMATO_LABEL[c.formato] || c.formato,
                          c.data_publicacao ? new Date(`${c.data_publicacao}T12:00:00`).toLocaleDateString("pt-BR") : "sem data",
                          c.hora_publicacao && `${c.hora_publicacao.slice(0, 5)}${c.turno === "almoco" ? " 🍽" : c.turno === "janta" ? " 🌙" : ""}`,
                          c.responsavel && nomePorUsuario[c.responsavel],
                        ].filter(Boolean).join(" · ")}
                      </div>
                      <div className="card-entrega">{botaoEntregue(c)}</div>
                    </div>
                  ))
                )}
              </div>
            </div>
          ))}
        </div>
      ) : view === "agendamentos" ? (
        <div className="agendamentos">
          <p className="helper-text">O que ainda vai ser publicado, do mais próximo para o mais distante. Clique num item para editar. Conteúdos sem data de publicação não aparecem aqui.</p>
          {agendamentos.atrasados.length > 0 && (
            <section className="agend-atrasados">
              <button type="button" className="agend-atrasados-cabeca" onClick={() => setAtrasadosAbertos((v) => !v)} aria-expanded={atrasadosAbertos}>
                <span>⚠ {agendamentos.atrasados.length} {agendamentos.atrasados.length === 1 ? "conteúdo atrasado" : "conteúdos atrasados"} <small>(a data passou e não foi aprovado nem programado)</small></span>
                <span>{atrasadosAbertos ? "▴ esconder" : "▾ ver"}</span>
              </button>
              {atrasadosAbertos && <div className="agend-lista">{agendamentos.atrasados.map((c) => itemAgendamento(c, true))}</div>}
            </section>
          )}
          {agendamentos.porDia.map(([data, itens]) => (
            <section key={data} className="agend-grupo">
              <h3 className="agend-dia">{tituloDia(data)} <span className="count">{itens.length}</span></h3>
              <div className="agend-lista">{itens.map((c) => itemAgendamento(c, false))}</div>
            </section>
          ))}
          {agendamentos.depois.length > 0 && (
            <section className="agend-grupo">
              <h3 className="agend-dia">Mais para frente <span className="count">{agendamentos.depois.length}</span></h3>
              <div className="agend-lista">{agendamentos.depois.map((c) => itemAgendamento(c, true))}</div>
            </section>
          )}
          {agendamentos.porDia.length === 0 && agendamentos.depois.length === 0 && <p className="empty-state">Nada agendado pelos próximos dias.</p>}
        </div>
      ) : view === "calendario" ? (
        <div className="calendar-shell">
          <div className="cal-toolbar compact">
            <div className="month-nav">
              <button onClick={() => setMesAtual((m) => new Date(m.getFullYear(), m.getMonth() - 1, 1))} aria-label="Mês anterior">‹</button>
              {formatarMesAno(mesAtual)}
              <button onClick={() => setMesAtual((m) => new Date(m.getFullYear(), m.getMonth() + 1, 1))} aria-label="Próximo mês">›</button>
            </div>
            <button className="btn-outline" type="button" onClick={() => setVersaoBusca((v) => v + 1)}>Atualizar</button>
          </div>
          <div className="calendar">
            <div className="cal-head-row">
              {DIAS_SEMANA.map((d) => <div key={d}>{d}</div>)}
            </div>
            <div className="cal-body">
              {dias.map((dia, idx) => {
                const itens = dia ? (conteudosPorDia[dia] || []) : [];
                return (
                  <div className="cal-cell" key={idx}>
                    {dia && <div className="day-num">{dia}</div>}
                    {itens.map((conteudo) => (
                      <div className={`calendar-card editavel${conteudo.aviso ? " card-aviso" : ""}`} key={conteudo.id} {...abreEdicao(conteudo)}>
                        <span className="calendar-card-time">
                          {conteudo.hora_publicacao ? conteudo.hora_publicacao.slice(0, 5) : "Agendar"}
                          {conteudo.turno === "almoco" && " 🍽"}
                          {conteudo.turno === "janta" && " 🌙"}
                        </span>
                        <span className="calendar-card-label">{clienteComAvatar(conteudo.cliente, 18)}</span>
                        <span className="calendar-card-title" title={conteudo.tema}>{conteudo.tema}</span>
                        <div className="tag-row">
                          {conteudo.aviso && <span className="tag tag-aviso">⚠ AVISO</span>}
                          <span className={`tag tag-${conteudo.status}`}>{COLUNAS.find((s) => s.key === conteudo.status)?.label || conteudo.status}</span>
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
        </div>
      ) : (
        <>

        <div className="tabela-scroll">
        <table className="conteudo-table">
          <thead>
            <tr>
              <th>Cliente</th>
              <th>Tema</th>
              <th>Formato</th>
              <th>Publicação</th>
              <th>Hora</th>
              <th>Responsável</th>
              <th>Redes</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {linhasTabela.map((c) => {
              const col = COLUNAS.find((k) => k.key === c.status);
              return (
                <tr key={c.id} className={`editavel${estaExpirado(c) ? " expirado" : ""}`} {...abreEdicao(c)}>
                  <td>{clienteComAvatar(c.cliente, 24)}</td>
                  <td>
                    {c.aviso && <span className="tag tag-aviso" style={{ marginRight: 6 }}>⚠ AVISO</span>}
                    {c.tema}
                  </td>
                  <td>{FORMATO_LABEL[c.formato] || "—"}</td>
                  <td>{c.data_publicacao ? new Date(`${c.data_publicacao}T12:00:00`).toLocaleDateString("pt-BR") : "—"}</td>
                  <td>
                    {c.hora_publicacao ? c.hora_publicacao.slice(0, 5) : c.turno ? "" : "—"}
                    {c.turno === "almoco" && " 🍽"}
                    {c.turno === "janta" && " 🌙"}
                  </td>
                  <td>{nomePorUsuario[c.responsavel] || "—"}</td>
                  <td className="col-redes">{nomesCanais(c.veiculacao) || "—"}</td>
                  <td>
                    {estaExpirado(c) ? (
                      <span className="status-expirado" title={`A data de publicação já passou · status: ${col?.label || c.status}`}>
                        ⏱ Expirado
                      </span>
                    ) : (
                      <span className="status-pill" style={{ background: `${col?.color}22`, color: col?.color }}>
                        {col?.label || c.status}
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        </div>
        </>
      )}

      {conteudoEmEdicao && (
        <ModalEditarConteudo
          conteudo={conteudoEmEdicao}
          titulo={`Editar conteúdo — ${clientesMap[conteudoEmEdicao.cliente] || `Cliente #${conteudoEmEdicao.cliente}`}`}
          onFechar={() => setConteudoEmEdicao(null)}
          onSalvo={(atualizado) => {
            setConteudos((items) => items.map((i) => (i.id === atualizado.id ? atualizado : i)));
            setConteudoEmEdicao(null);
          }}
          onApagado={(apagadoId) => {
            setConteudos((items) => items.filter((i) => i.id !== apagadoId));
            setConteudoEmEdicao(null);
          }}
        />
      )}
    </>
  );
}
