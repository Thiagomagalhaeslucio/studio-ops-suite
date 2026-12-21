import { useEffect, useMemo, useState } from "react";
import { api } from "../api/client";
import { formatarDias, formatarMesAno } from "../utils/datas";

/*
  Aba "Relatório" do cliente: números do mês calculados no front a partir
  dos conteúdos e captações que a página já carregou (sem endpoint novo).

  - Aprovados: status "aprovado" com data no mês · taxa = aprovados / conteúdos do mês
  - Publicados: status "programado" cuja data de publicação já passou (até hoje)
  - Atrasados: data de publicação já passou e o status ainda não é "aprovado" nem "programado"
  - Tempo médio de entrega: GET /api/conteudos/metricas/tempo-medio/?cliente=&mes= (R5)

  Barras numa cor só (o tamanho é a quantidade); o status é identificado
  pelo nome + bolinha da cor do status, nunca só pela cor.
*/

const STATUS = [
  { key: "rascunho", label: "Rascunho", cor: "#a1a1aa" },
  { key: "em_aprovacao", label: "Em aprovação", cor: "#fbbf24" },
  { key: "ajuste", label: "Ajuste", cor: "#93c5fd" },
  { key: "aprovado", label: "Aprovado", cor: "#4ade80" },
  { key: "programado", label: "Programado", cor: "#c4b5fd" },
];
const FORMATOS = [
  { key: "estatico", label: "Estático" },
  { key: "carrossel", label: "Carrossel" },
  { key: "reels", label: "Reels" },
  { key: "story", label: "Story" },
  { key: "", label: "Sem formato" },
];

const dataLocal = (iso) => new Date(`${iso}T12:00:00`);
const pct = (parte, total) => (total ? Math.round((parte / total) * 100) : 0);

function ListaBarras({ titulo, linhas, total }) {
  const maior = Math.max(1, ...linhas.map((l) => l.valor));
  return (
    <div className="rel-card">
      <h4>{titulo}</h4>
      <div className="rel-barras" role="table" aria-label={titulo}>
        {linhas.map((l) => (
          <div className="rel-linha" role="row" key={l.key} title={`${l.label}: ${l.valor} de ${total} (${pct(l.valor, total)}%)`}>
            <span className="rel-rotulo" role="cell">
              {l.cor && <i className="rel-ponto" style={{ background: l.cor }} aria-hidden="true" />}
              {l.label}
            </span>
            <span className="rel-trilho" role="cell" aria-hidden="true">
              {l.valor > 0 && <span className="rel-barra" style={{ width: `${(l.valor / maior) * 100}%` }} />}
            </span>
            <span className="rel-valor" role="cell">
              {l.valor} <small>{pct(l.valor, total)}%</small>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function RelatorioCliente({ clienteId, conteudos, sessoes }) {
  const [mes, setMes] = useState(() => new Date());
  const [tempoMedio, setTempoMedio] = useState(null); // { tempo_medio_dias, quantidade } | null

  useEffect(() => {
    const chave = `${mes.getFullYear()}-${String(mes.getMonth() + 1).padStart(2, "0")}`;
    setTempoMedio(null);
    api.get("/conteudos/metricas/tempo-medio/", { params: { cliente: clienteId, mes: chave } })
      .then(({ data }) => setTempoMedio(data))
      .catch(() => setTempoMedio(null));
  }, [clienteId, mes]);

  const dados = useMemo(() => {
    const hoje = new Date();
    hoje.setHours(23, 59, 59);
    const doMes = conteudos.filter((c) => {
      if (!c.data_publicacao) return false;
      const d = dataLocal(c.data_publicacao);
      return d.getFullYear() === mes.getFullYear() && d.getMonth() === mes.getMonth();
    });
    const aprovados = doMes.filter((c) => c.status === "aprovado");
    const publicados = doMes.filter((c) => c.status === "programado" && dataLocal(c.data_publicacao) <= hoje);
    const atrasados = doMes.filter((c) => c.status !== "aprovado" && c.status !== "programado" && dataLocal(c.data_publicacao) < hoje);
    const captacoes = sessoes.filter((s) => {
      const d = dataLocal(s.data_captacao);
      return d.getFullYear() === mes.getFullYear() && d.getMonth() === mes.getMonth();
    });
    return {
      total: doMes.length,
      aprovados: aprovados.length,
      publicados: publicados.length,
      atrasados: atrasados.length,
      captacoes: captacoes.length,
      videos: captacoes.reduce((soma, s) => soma + (s.quantidade_conteudos || 0), 0),
      porStatus: STATUS.map((s) => ({ ...s, valor: doMes.filter((c) => c.status === s.key).length })),
      porFormato: FORMATOS.map((f) => ({ ...f, valor: doMes.filter((c) => (c.formato || "") === f.key).length })).filter(
        (f) => f.key || f.valor,
      ),
    };
  }, [conteudos, sessoes, mes]);

  const ultimaSessao = sessoes[0];
  const mudarMes = (delta) => setMes((m) => new Date(m.getFullYear(), m.getMonth() + delta, 1));

  return (
    <div className="relatorio">
      <div className="rel-topo">
        <div className="month-nav">
          <button onClick={() => mudarMes(-1)} aria-label="Mês anterior">‹</button>
          {formatarMesAno(mes)}
          <button onClick={() => mudarMes(1)} aria-label="Próximo mês">›</button>
        </div>
        <span className="rel-nota">Contando os conteúdos com data de publicação neste mês.</span>
      </div>

      <div className="rel-kpis">
        <div className="rel-kpi">
          <span className="rel-kpi-rotulo">Conteúdos no mês</span>
          <strong>{dados.total}</strong>
        </div>
        <div className="rel-kpi">
          <span className="rel-kpi-rotulo">Aprovados</span>
          <strong>{dados.aprovados}</strong>
          <span className="rel-kpi-extra">{pct(dados.aprovados, dados.total)}% de aprovação</span>
        </div>
        <div className="rel-kpi">
          <span className="rel-kpi-rotulo">Publicados</span>
          <strong>{dados.publicados}</strong>
          <span className="rel-kpi-extra">programados com data já passada</span>
        </div>
        <div className={`rel-kpi${dados.atrasados ? " rel-kpi-alerta" : ""}`}>
          <span className="rel-kpi-rotulo">{dados.atrasados ? "⚠ Atrasados" : "Atrasados"}</span>
          <strong>{dados.atrasados}</strong>
          <span className="rel-kpi-extra">data passou e não foi aprovado</span>
        </div>
        <div className="rel-kpi">
          <span className="rel-kpi-rotulo">Captações</span>
          <strong>{dados.captacoes}</strong>
          <span className="rel-kpi-extra">{dados.videos} vídeo(s) captado(s)</span>
        </div>
        <div className="rel-kpi">
          <span className="rel-kpi-rotulo">Tempo médio de entrega</span>
          <strong>{formatarDias(tempoMedio?.tempo_medio_dias)}</strong>
          <span className="rel-kpi-extra">
            {tempoMedio?.quantidade
              ? `baseado em ${tempoMedio.quantidade} conteúdo(s), entregues neste mês`
              : "preencha início e entrega nos conteúdos"}
          </span>
        </div>
      </div>

      {dados.total === 0 ? (
        <p className="empty-state">Nenhum conteúdo com data de publicação em {formatarMesAno(mes).toLowerCase()}.</p>
      ) : (
        <div className="rel-graficos">
          <ListaBarras titulo="Por status" linhas={dados.porStatus} total={dados.total} />
          <ListaBarras titulo="Por formato" linhas={dados.porFormato} total={dados.total} />
        </div>
      )}

      <h4 className="rel-secao">Último relatório da captação</h4>
      {ultimaSessao ? (
        <div className="info-card">
          <h4>Relatório da captação de {dataLocal(ultimaSessao.data_captacao).toLocaleDateString("pt-BR")}</h4>
          <p>{ultimaSessao.observacoes || "Nenhum relatório escrito nesta captação."}</p>
          <div className="meta">{ultimaSessao.quantidade_conteudos} vídeo(s) captado(s)</div>
        </div>
      ) : (
        <p className="empty-state">Nenhuma captação registrada para este cliente ainda.</p>
      )}
    </div>
  );
}
