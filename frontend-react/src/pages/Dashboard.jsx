import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { api, buscarClientes } from "../api/client";
import { nomeUsuario, useUsuarios } from "../components/CampoResponsavel";
import { useAuth } from "../context/AuthContext";
import { formatarDias } from "../utils/datas";
import { ACOES } from "../utils/acoesAuditoria";
import "./Dashboard.css";

/*
  Migrado de frontend/src/pages/dashboard.html.

  "Status dos conteúdos" agora é calculado a partir de GET /api/conteudos/
  (campo `status`, que já bate com a legenda do protótipo: Rascunho / Em
  aprovação / Ajuste / Aprovado).

  "Status de Veiculação" não tem um campo próprio no backend ainda — o
  protótipo mostrava Não programado / Programado / Prog. Automático /
  Publicado, mas o model Conteudo só tem `data_publicacao`. Aqui deduzimos
  Não programado / Programado (data futura) / Publicado (data passada) a
  partir disso; "Programação Automática" fica zerado até existir um campo
  equivalente por conteúdo (hoje só existe `programacao_automatica_beta`
  no Cliente, não no Conteúdo).

  "Comparativo de Métricas": mês atual × mês passado, calculado no front
  pelos conteúdos com data de publicação em cada mês. Tempo médio de
  entrega depende de data_inicio/data_entrega (R5).

  "Atividade recente": para o Admin, os últimos registros da Auditoria
  (GET /api/auditoria/, R9) quando existir; senão (e para funcionário), os
  conteúdos criados por último.
*/
const STATUS_CONFIG = [
  { key: "rascunho", label: "Rascunho", color: "var(--gray-dot)" },
  { key: "em_aprovacao", label: "Em aprovação", color: "var(--orange)" },
  { key: "ajuste", label: "Ajuste", color: "var(--blue)" },
  { key: "aprovado", label: "Aprovado", color: "var(--green)" },
  { key: "programado", label: "Programado", color: "var(--purple-soft)" },
];

const hojeISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const mesDe = (iso) => iso.slice(0, 7); // "2026-10"
function chaveMes(deslocamento) {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() + deslocamento);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}
const nomeMesCurto = (chave) => new Date(`${chave}-15T12:00:00`).toLocaleDateString("pt-BR", { month: "short" }).replace(".", "");

function Variacao({ atual, anterior, sufixo = "", mesAnterior }) {
  if (anterior === null || anterior === undefined) return null;
  const dif = atual - anterior;
  const texto = `${dif > 0 ? "+" : ""}${dif}${sufixo} vs ${mesAnterior}`;
  return (
    <span className={`metric-variacao ${dif > 0 ? "sobe" : dif < 0 ? "desce" : ""}`}>
      {dif > 0 ? "↑" : dif < 0 ? "↓" : "="} {texto}
    </span>
  );
}

export default function Dashboard() {
  const { user } = useAuth();
  const usuarios = useUsuarios();
  const [clientesMap, setClientesMap] = useState({});
  const [auditoria, setAuditoria] = useState(null); // null = sem auditoria (usa conteúdos recentes)
  const [resumo, setResumo] = useState(null); // GET /conteudos/metricas/resumo/
  const [tempoMedio, setTempoMedio] = useState(null);
  const [historico, setHistorico] = useState([]); // meses de GET /conteudos/metricas/historico/
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");

  useEffect(() => {
    api.get("/conteudos/metricas/resumo/")
      .then(({ data }) => setResumo(data))
      .catch(() => setErro("Não foi possível carregar os conteúdos do servidor."))
      .finally(() => setCarregando(false));
    buscarClientes()
      .then((cs) => setClientesMap(Object.fromEntries(cs.map((c) => [c.id, c.nome]))))
      .catch(() => {});
  }, []);

  useEffect(() => {
    api.get("/conteudos/metricas/historico/", { params: { meses: 12 } })
      .then(({ data }) => setHistorico(data.meses || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    api.get("/conteudos/metricas/tempo-medio/", { params: { mes: chaveMes(0) } })
      .then(({ data }) => setTempoMedio(data))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (user?.papel !== "admin") return;
    api.get("/auditoria/")
      .then(({ data }) => setAuditoria((data.results ?? data).slice(0, 5)))
      .catch(() => setAuditoria(null)); // 404 enquanto o R9 não existir
  }, [user?.papel]);

  // Comparativo: os dois últimos meses do histórico (pela data de publicação).
  const comparativo = useMemo(() => {
    const resumir = (m) => {
      const total = m?.total || 0;
      const aprovados = m?.aprovados || 0;
      return { total, aprovados, taxa: total ? Math.round((aprovados / total) * 100) : 0 };
    };
    return {
      atual: resumir(historico[historico.length - 1]),
      anterior: resumir(historico[historico.length - 2]),
      nomeAnterior: nomeMesCurto(chaveMes(-1)),
    };
  }, [historico]);

  const recentes = resumo?.recentes || [];
  const totalConteudos = resumo?.total || 0;
  const statusCounts = resumo?.por_status || {};
  const veiculacao = {
    naoProgramado: resumo?.veiculacao.nao_programado || 0,
    programado: resumo?.veiculacao.programado || 0,
    publicado: resumo?.veiculacao.publicado || 0,
  };

  const dataHoje = new Date().toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "long",
  });

  const pct = (n) => (totalConteudos ? (n / totalConteudos) * 100 : 0);

  return (
    <>
      <div className="topbar">
        <div>
          <h2>Dashboard</h2>
          <p>Resumo do dia e atividades recentes</p>
        </div>
        <div className="date-chip">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="4" width="18" height="18" rx="2" />
            <line x1="16" y1="2" x2="16" y2="6" />
            <line x1="8" y1="2" x2="8" y2="6" />
            <line x1="3" y1="10" x2="21" y2="10" />
          </svg>
          Hoje, {dataHoje}
        </div>
      </div>

      {erro && <div className="error-banner">{erro}</div>}

      <h3 className="section-title">Status dos conteúdos</h3>
      <div className="status-grid">
        <div className="status-card">
          <div className="status-card-head">
            <h4>Status de Aprovação</h4>
            <span className="badge blue">Total: {totalConteudos}</span>
          </div>
          <div className="bar">
            {STATUS_CONFIG.map((s) => (
              <span key={s.key} style={{ width: `${pct(statusCounts[s.key])}%`, background: s.color }} />
            ))}
          </div>
          <div className="legend">
            {STATUS_CONFIG.map((s) => (
              <span className="item" key={s.key}>
                <i className="swatch" style={{ background: s.color }} />
                {s.label} <b>{statusCounts[s.key]}</b>
              </span>
            ))}
          </div>
        </div>

        <div className="status-card">
          <div className="status-card-head">
            <h4>Status de Veiculação</h4>
            <span className="badge green">Total: {totalConteudos}</span>
          </div>
          <div className="bar">
            <span style={{ width: `${pct(veiculacao.naoProgramado)}%`, background: "var(--gray-dot)" }} />
            <span style={{ width: `${pct(veiculacao.programado)}%`, background: "#d4d4d8" }} />
            <span style={{ width: `${pct(veiculacao.publicado)}%`, background: "var(--green)" }} />
          </div>
          <div className="legend">
            <span className="item"><i className="swatch" style={{ background: "var(--gray-dot)" }} />Não programado <b>{veiculacao.naoProgramado}</b></span>
            <span className="item"><i className="swatch" style={{ background: "#d4d4d8" }} />Programado <b>{veiculacao.programado}</b></span>
            <span className="item"><i className="swatch" style={{ background: "var(--green)" }} />Publicado <b>{veiculacao.publicado}</b></span>
          </div>
        </div>
      </div>

      <div className="metrics-head">
        <h3 className="section-title" style={{ marginBottom: 0 }}>Comparativo de Métricas</h3>
        <span className="hint">Mês atual vs {comparativo.nomeAnterior} · pela data de publicação</span>
      </div>
      <div className="metrics-grid">
        <div className="metric-card">
          <div className="metric-card-head"><h4>Produções no mês</h4><span className="metric-pill">Mês atual</span></div>
          <div className="metric-value">{comparativo.atual.total}</div>
          <Variacao atual={comparativo.atual.total} anterior={comparativo.anterior.total} mesAnterior={comparativo.nomeAnterior} />
        </div>
        <div className="metric-card">
          <div className="metric-card-head"><h4>Taxa de Aprovação</h4><span className="metric-pill">%</span></div>
          <div className="metric-value">{comparativo.atual.total ? `${comparativo.atual.taxa}%` : "—"}</div>
          {comparativo.atual.total > 0 && comparativo.anterior.total > 0 && (
            <Variacao atual={comparativo.atual.taxa} anterior={comparativo.anterior.taxa} sufixo=" pts" mesAnterior={comparativo.nomeAnterior} />
          )}
        </div>
        <div className="metric-card">
          <div className="metric-card-head"><h4>Produções Aprovadas</h4><span className="metric-pill">Mês atual</span></div>
          <div className="metric-value">{comparativo.atual.aprovados}</div>
          <Variacao atual={comparativo.atual.aprovados} anterior={comparativo.anterior.aprovados} mesAnterior={comparativo.nomeAnterior} />
        </div>
        <div className="metric-card">
          <div className="metric-card-head"><h4>Tempo Médio de Entrega</h4><span className="metric-pill">dias</span></div>
          <div className="metric-value">{formatarDias(tempoMedio?.tempo_medio_dias)}</div>
          <div className="metric-note">
            {tempoMedio?.quantidade
              ? `Mês atual, baseado em ${tempoMedio.quantidade} conteúdo(s) com início e entrega.`
              : "Preencha início e entrega nos conteúdos para ver a média."}
          </div>
        </div>
      </div>

      {historico.some((m) => m.total > 0) && (
        <div className="historico-card">
          <div className="metrics-head">
            <h3 className="section-title" style={{ marginBottom: 0 }}>Histórico de produção</h3>
            <span className="hint">Últimos 12 meses · pela data de publicação</span>
          </div>
          <div className="historico-barras">
            {historico.map((m) => {
              const maximo = Math.max(...historico.map((x) => x.total), 1);
              return (
                <div key={m.mes} className="historico-col" title={`${m.total} no mês · ${m.aprovados} aprovados · ${m.publicados} publicados · ${m.atrasados} atrasados`}>
                  <span className="historico-num">{m.total}</span>
                  <div className="historico-barra" style={{ height: `${(m.total / maximo) * 100}%` }}>
                    <i style={{ height: m.total ? `${(m.aprovados / m.total) * 100}%` : 0 }} />
                  </div>
                  <span className="historico-mes">{nomeMesCurto(m.mes)}</span>
                </div>
              );
            })}
          </div>
          <div className="legend">
            <span className="item"><i className="swatch" style={{ background: "var(--green)" }} />Aprovados</span>
            <span className="item"><i className="swatch" style={{ background: "var(--gray-dot)" }} />Demais</span>
          </div>
        </div>
      )}

      <div className="lower-grid">
        <div>
          <h3 className="section-title">Atalhos rápidos</h3>
          <div className="shortcuts-col">
            <Link className="shortcut-card" to="/clientes">
              <div className="shortcut-top">
                <div className="icon-box">
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></svg>
                </div>
                <span className="chevron">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6" /></svg>
                </span>
              </div>
              <h5>Novo Cliente</h5>
              <p>Cadastrar novo cliente</p>
            </Link>

            <Link className="shortcut-card" to="/captacoes">
              <div className="shortcut-top">
                <div className="icon-box">
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M9 9h6v6H9z" /></svg>
                </div>
                <span className="chevron">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6" /></svg>
                </span>
              </div>
              <h5>Nova Captação</h5>
              <p>Registrar relatório de gravação</p>
            </Link>
          </div>
        </div>

        <div>
          <h3 className="section-title" style={{ opacity: 0, userSelect: "none" }}>.</h3>
          <div className="shortcuts-col">
            <Link className="shortcut-card" to="/conteudos">
              <div className="shortcut-top">
                <div className="icon-box">
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6" /></svg>
                </div>
                <span className="chevron">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6" /></svg>
                </span>
              </div>
              <h5>Novo Conteúdo</h5>
              <p>Criar peça de conteúdo</p>
            </Link>

            <Link className="shortcut-card" to="/conteudos/fila-edicao">
              <div className="shortcut-top">
                <div className="icon-box">
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="20" x2="12" y2="10" /><line x1="18" y1="20" x2="18" y2="4" /><line x1="6" y1="20" x2="6" y2="16" /></svg>
                </div>
                <span className="chevron">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6" /></svg>
                </span>
              </div>
              <h5>Fila de Edição</h5>
              <p>Ver vídeos em produção</p>
            </Link>
          </div>
        </div>

        <div>
          <h3 className="section-title">Atividade recente</h3>
          <div className="activity-card">
            {carregando ? (
              <p className="empty-state">Carregando...</p>
            ) : auditoria && auditoria.length > 0 ? (
              auditoria.map((r) => {
                const usuario = typeof r.usuario === "object" ? r.usuario : usuarios.find((u) => u.id === r.usuario);
                return (
                  <div className="activity-item" key={`a${r.id}`}>
                    <div className="activity-icon" style={{ color: ACOES[r.acao]?.cor }}>
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /></svg>
                    </div>
                    <div className="activity-text">
                      <div className="title">{nomeUsuario(usuario) || "Alguém"} {r.descricao}</div>
                      <div className="by">{ACOES[r.acao]?.label || r.acao}</div>
                    </div>
                    <div className="activity-time">{new Date(r.criado_em).toLocaleDateString("pt-BR")}</div>
                  </div>
                );
              })
            ) : recentes.length === 0 ? (
              <p className="empty-state">Sem atividade recente.</p>
            ) : (
              recentes.map((c) => (
                <div className="activity-item" key={c.id}>
                  <div className="activity-icon">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 11l3 3L22 4" /><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" /></svg>
                  </div>
                  <div className="activity-text">
                    <div className="title">Conteúdo criado: &quot;{c.tema}&quot;</div>
                    <div className="by">
                      <b>{clientesMap[c.cliente] || `Cliente #${c.cliente}`}</b> · {STATUS_CONFIG.find((x) => x.key === c.status)?.label || c.status}
                    </div>
                  </div>
                  <div className="activity-time">
                    {c.criado_em ? new Date(c.criado_em).toLocaleDateString("pt-BR") : ""}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </>
  );
}
