import { useEffect, useMemo, useState } from "react";
import { buscarClientes, buscarTodos } from "../api/client";
import { nomeUsuario, useUsuarios } from "../components/CampoResponsavel";
import { useAuth } from "../context/AuthContext";
import { formatarMesAno } from "../utils/datas";
import "./ClienteDetalhe.css";
import "./Desempenho.css";

/*
  Desempenho por funcionário:
  o Admin vê a equipe toda e cada pessoa; o funcionário vê só os próprios números.
  Tudo calculado no front com endpoints que já existem (sem endpoint novo):
  - Conteúdos do mês (por data de publicação) onde a pessoa é o `responsavel`
  - Captações do mês (`responsavel`), itens da Fila (`editor_responsavel`) e tarefas (`responsavel`)
  - Tempo médio: ainda calculado em `calcular`, mas escondido da tela (a equipe edita e entrega no mesmo dia; pedido de 26/11/2026)
  - Vídeos editados: itens da Fila que entraram em "Pronto!" no mês (`pronto_em`), creditados ao
    `editor_responsavel` (nunca a quem aprovou/mexeu no item), com a contagem por cliente
*/

const isoLocal = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const pct = (parte, total) => (total ? Math.round((parte / total) * 100) : 0);
const diasEntre = (inicio, fim) => Math.round((new Date(`${fim}T12:00:00`) - new Date(`${inicio}T12:00:00`)) / 86400000);

function calcular(ids, { conteudos, sessoes, fila, tags, tarefas, desde, ate }, hoje) {
  const meu = (id) => ids === null || ids.includes(id);
  const cs = conteudos.filter((c) => meu(c.responsavel));
  const aprovados = cs.filter((c) => c.status === "aprovado").length;
  const atrasados = cs.filter((c) => c.data_publicacao && c.data_publicacao < hoje && c.status !== "aprovado" && c.status !== "programado").length;
  const duracoes = cs
    .filter((c) => c.data_inicio && c.data_entrega)
    .map((c) => diasEntre(c.data_inicio, c.data_entrega))
    .filter((d) => d >= 0);
  const prontoId = tags.find((t) => t.nome === "Pronto!")?.id;
  const itensFila = fila.filter((i) => meu(i.editor_responsavel));
  // Entregue no mês = entrou em "Pronto!" dentro do mês selecionado (data local).
  const editados = itensFila.filter((i) => {
    if (i.tag_edicao !== prontoId || !i.pronto_em) return false;
    const dia = isoLocal(new Date(i.pronto_em));
    return dia >= desde && dia <= ate;
  });
  const porCliente = {};
  editados.forEach((i) => { porCliente[i.cliente] = (porCliente[i.cliente] || 0) + 1; });
  const ts = tarefas.filter((t) => meu(t.responsavel));
  return {
    total: cs.length,
    aprovados,
    taxa: pct(aprovados, cs.length),
    atrasados,
    tempoMedio: duracoes.length ? duracoes.reduce((a, b) => a + b, 0) / duracoes.length : null,
    captacoes: sessoes.filter((s) => meu(s.responsavel)).length,
    editados: editados.length,
    editadosPorCliente: Object.entries(porCliente).map(([cliente, qtd]) => ({ cliente: Number(cliente), qtd })).sort((a, b) => b.qtd - a.qtd),
    filaAbertos: itensFila.filter((i) => i.tag_edicao !== prontoId).length,
    tarefasPendentes: ts.filter((t) => !t.concluida).length,
    tarefasFeitas: ts.filter((t) => t.concluida).length,
  };
}

export default function Desempenho() {
  const { user } = useAuth();
  const isAdmin = user?.papel === "admin";
  const usuarios = useUsuarios();
  const [mes, setMes] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState("");
  const [selecionado, setSelecionado] = useState("todos");
  const [clientes, setClientes] = useState([]);

  useEffect(() => { buscarClientes().then(setClientes).catch(() => {}); }, []);

  useEffect(() => {
    const ano = mes.getFullYear();
    const m = mes.getMonth();
    const desde = isoLocal(new Date(ano, m, 1));
    const ate = isoLocal(new Date(ano, m + 1, 0));
    setErro("");
    Promise.all([
      buscarTodos("/conteudos/", { publicado_desde: desde, publicado_ate: ate }),
      buscarTodos("/captacao/"),
      buscarTodos("/fila-edicao/"),
      buscarTodos("/fila-edicao/tags/"),
      buscarTodos("/tarefas/"),
    ])
      .then(([conteudos, todasSessoes, fila, tags, tarefas]) => {
        const sessoes = todasSessoes.filter((s) => s.data_captacao >= desde && s.data_captacao <= ate);
        setDados({ conteudos, sessoes, fila, tags, tarefas, desde, ate });
      })
      .catch(() => setErro("Não foi possível carregar os números."));
  }, [mes]);

  const hoje = isoLocal(new Date());
  const pessoas = useMemo(() => usuarios.filter((u) => u.is_active !== false), [usuarios]);

  // Funcionário só enxerga a si mesmo; Admin escolhe "equipe toda" ou uma pessoa.
  const escopoIds = !isAdmin ? [user?.id] : selecionado === "todos" ? null : [Number(selecionado)];
  const resumo = useMemo(() => (dados ? calcular(escopoIds, dados, hoje) : null), [dados, selecionado, isAdmin, user?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const porPessoa = useMemo(
    () => (dados && isAdmin ? pessoas.map((p) => ({ pessoa: p, r: calcular([p.id], dados, hoje) })) : []),
    [dados, isAdmin, pessoas], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const mudarMes = (delta) => setMes((atual) => new Date(atual.getFullYear(), atual.getMonth() + delta, 1));
  const quem = !isAdmin ? "Seus números" : selecionado === "todos" ? "Equipe toda" : nomeUsuario(pessoas.find((p) => p.id === Number(selecionado)));

  return (
    <>
      <div className="topbar">
        <div>
          <h2>{isAdmin ? "Desempenho da equipe" : "Meu desempenho"}</h2>
          <p>{isAdmin ? "Os números de cada funcionário e da equipe toda no mês." : "Seus números no mês."}</p>
        </div>
      </div>

      {erro && <div className="error-banner">{erro}</div>}

      <div className="rel-topo">
        <div className="month-nav">
          <button onClick={() => mudarMes(-1)} aria-label="Mês anterior">‹</button>
          {formatarMesAno(mes)}
          <button onClick={() => mudarMes(1)} aria-label="Próximo mês">›</button>
        </div>
        <span className="rel-nota">Conteúdos pela data de publicação e captações pela data da captação neste mês. Vídeos editados pela data em que ficaram "Pronto!". Fila aberta e tarefas mostram a situação atual.</span>
      </div>

      {!resumo ? (
        !erro && <p className="empty-state">Carregando...</p>
      ) : (
        <>
          <h3 className="section-title">{quem}</h3>
          <div className="rel-kpis">
            <div className="rel-kpi">
              <span className="rel-kpi-rotulo">Conteúdos sob responsabilidade</span>
              <strong>{resumo.total}</strong>
            </div>
            <div className="rel-kpi">
              <span className="rel-kpi-rotulo">Aprovados</span>
              <strong>{resumo.aprovados}</strong>
              <span className="rel-kpi-extra">{resumo.taxa}% de aprovação</span>
            </div>
            <div className={`rel-kpi${resumo.atrasados ? " rel-kpi-alerta" : ""}`}>
              <span className="rel-kpi-rotulo">{resumo.atrasados ? "⚠ Atrasados" : "Atrasados"}</span>
              <strong>{resumo.atrasados}</strong>
              <span className="rel-kpi-extra">data passou e não foi aprovado</span>
            </div>
            <div className="rel-kpi">
              <span className="rel-kpi-rotulo">Captações feitas</span>
              <strong>{resumo.captacoes}</strong>
            </div>
            <div className="rel-kpi">
              <span className="rel-kpi-rotulo">Vídeos editados no mês</span>
              <strong>{resumo.editados}</strong>
              <span className="rel-kpi-extra">{resumo.filaAbertos} ainda em andamento na Fila</span>
            </div>
            <div className="rel-kpi">
              <span className="rel-kpi-rotulo">Tarefas a fazer</span>
              <strong>{resumo.tarefasPendentes}</strong>
              <span className="rel-kpi-extra">{resumo.tarefasFeitas} já feitas</span>
            </div>
          </div>

          {resumo.editadosPorCliente.length > 0 && (
            <>
              <h3 className="section-title">Vídeos editados por cliente</h3>
              <div className="desempenho-tabela-wrap">
                <table className="desempenho-tabela">
                  <thead><tr><th>Cliente</th><th>Vídeos entregues</th></tr></thead>
                  <tbody>
                    {resumo.editadosPorCliente.map(({ cliente, qtd }) => (
                      <tr key={cliente}>
                        <td>{clientes.find((c) => c.id === cliente)?.nome || `Cliente #${cliente}`}</td>
                        <td>{qtd}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {isAdmin && (
            <>
              <h3 className="section-title">Por pessoa</h3>
              <div className="desempenho-tabela-wrap">
                <table className="desempenho-tabela">
                  <thead>
                    <tr>
                      <th>Pessoa</th>
                      <th>Conteúdos</th>
                      <th>Aprovação</th>
                      <th>Atrasados</th>
                      <th>Captações</th>
                      <th>Vídeos editados</th>
                      <th>Tarefas a fazer</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className={selecionado === "todos" ? "ativa" : ""}>
                      <td><button type="button" className="link-btn" onClick={() => setSelecionado("todos")}>Equipe toda</button></td>
                      {linha(calcular(null, dados, hoje))}
                    </tr>
                    {porPessoa.map(({ pessoa, r }) => (
                      <tr key={pessoa.id} className={selecionado === String(pessoa.id) ? "ativa" : ""}>
                        <td><button type="button" className="link-btn" onClick={() => setSelecionado(String(pessoa.id))}>{nomeUsuario(pessoa)}</button></td>
                        {linha(r)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </>
      )}
    </>
  );
}

function linha(r) {
  return (
    <>
      <td>{r.total}</td>
      <td>{r.total ? `${r.taxa}%` : "—"}</td>
      <td className={r.atrasados ? "desempenho-alerta" : ""}>{r.atrasados}</td>
      <td>{r.captacoes}</td>
      <td>{r.editados}</td>
      <td>{r.tarefasPendentes}</td>
    </>
  );
}
