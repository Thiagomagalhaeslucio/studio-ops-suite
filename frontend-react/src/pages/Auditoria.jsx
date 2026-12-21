import { useEffect, useState } from "react";
import { api } from "../api/client";
import AguardandoBackend, { rotaAindaNaoExiste } from "../components/AguardandoBackend";
import { CampoData, dataCompleta } from "../components/CampoDataHora";
import { nomeUsuario, useUsuarios } from "../components/CampoResponsavel";
import { ACOES } from "../utils/acoesAuditoria";
import "./Auditoria.css";

/*
  Auditoria (só Admin): quem criou/apagou/excluiu/alterou o quê e quando.
  Consome GET /api/auditoria/ no formato combinado: { id, usuario, acao, tipo, objeto_id, descricao,
  detalhes, ip, criado_em }, paginado, filtros usuario/acao/tipo/desde/ate/search.
  Registros ficam 60 dias. Enquanto a rota não existir (404), mostra o aviso.
*/


const TIPOS = {
  cliente: "Cliente",
  conteudo: "Conteúdo",
  captacao: "Captação",
  item_fila: "Fila de Edições",
  criterio: "Critério",
  info_importante: "Informação importante",
  contrato: "Contrato",
  sessao: "Acesso",
  usuario: "Usuário",
  tarefa: "Tarefa",
};

const FILTROS_VAZIOS = { usuario: "", acao: "", tipo: "", desde: "", ate: "", search: "" };

function quando(iso) {
  const d = new Date(iso);
  return `${d.toLocaleDateString("pt-BR")} ${d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`;
}

// `detalhes` do contrato: { antes: {...}, depois: {...} } → linhas campo / antes / depois.
function Detalhes({ detalhes }) {
  if (!detalhes || typeof detalhes !== "object") return null;
  const { antes = {}, depois = {} } = detalhes;
  const campos = [...new Set([...Object.keys(antes), ...Object.keys(depois)])];
  if (!campos.length) return <pre className="aud-json">{JSON.stringify(detalhes, null, 2)}</pre>;
  return (
    <table className="aud-diff">
      <thead>
        <tr><th>Campo</th><th>Antes</th><th>Depois</th></tr>
      </thead>
      <tbody>
        {campos.map((c) => (
          <tr key={c}>
            <td>{c}</td>
            <td>{antes[c] ?? "—"}</td>
            <td>{depois[c] ?? "—"}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function Auditoria() {
  const usuarios = useUsuarios();
  const [filtros, setFiltros] = useState(FILTROS_VAZIOS);
  const [registros, setRegistros] = useState([]);
  const [proxima, setProxima] = useState(null);
  const [total, setTotal] = useState(0);
  const [carregando, setCarregando] = useState(true);
  const [semBackend, setSemBackend] = useState(false);
  const [erro, setErro] = useState("");
  const [aberto, setAberto] = useState(null);

  const nomeDe = (usuario) => {
    if (usuario && typeof usuario === "object") return nomeUsuario(usuario);
    return nomeUsuario(usuarios.find((u) => u.id === usuario)) || (usuario ? `Usuário #${usuario}` : "Alguém");
  };

  useEffect(() => {
    if (!dataCompleta(filtros.desde) || !dataCompleta(filtros.ate)) return;
    const params = Object.fromEntries(Object.entries(filtros).filter(([, v]) => v));
    const espera = setTimeout(() => {
      setCarregando(true);
      setErro("");
      api.get("/auditoria/", { params })
        .then(({ data }) => {
          setRegistros(data.results ?? data);
          setProxima(data.next ?? null);
          setTotal(data.count ?? (data.results ?? data).length);
          setSemBackend(false);
        })
        .catch((err) => (rotaAindaNaoExiste(err) ? setSemBackend(true) : setErro("Não foi possível carregar a auditoria.")))
        .finally(() => setCarregando(false));
    }, 300); // espera parar de digitar na busca
    return () => clearTimeout(espera);
  }, [filtros]);

  async function carregarMais() {
    try {
      const { data } = await api.get(proxima);
      setRegistros((rs) => [...rs, ...(data.results ?? [])]);
      setProxima(data.next ?? null);
    } catch {
      setErro("Não foi possível carregar mais registros.");
    }
  }

  const filtrando = Object.values(filtros).some(Boolean);
  const mudar = (campo, valor) => setFiltros((f) => ({ ...f, [campo]: valor }));

  return (
    <>
      <div className="topbar">
        <div>
          <h2>Auditoria</h2>
          <p>Quem criou, apagou ou alterou o quê no sistema — registros dos últimos 60 dias.</p>
        </div>
      </div>

      {semBackend && (
        <AguardandoBackend tarefa="R9">
          Quando o servidor começar a registrar, aparecem aqui: clientes, conteúdos, captações e itens da Fila criados ou
          apagados, clientes excluídos/restaurados, mudanças em contrato, aprovações e logins (inclusive tentativas que falharam).
        </AguardandoBackend>
      )}
      {erro && <div className="error-banner">{erro}</div>}

      <div className="aud-filtros">
        <input
          type="search"
          placeholder="Buscar na descrição..."
          value={filtros.search}
          onChange={(e) => mudar("search", e.target.value)}
          aria-label="Buscar"
        />
        <select value={filtros.usuario} onChange={(e) => mudar("usuario", e.target.value)} aria-label="Filtrar por pessoa">
          <option value="">Todas as pessoas</option>
          {usuarios.map((u) => <option key={u.id} value={u.id}>{nomeUsuario(u)}</option>)}
        </select>
        <select value={filtros.acao} onChange={(e) => mudar("acao", e.target.value)} aria-label="Filtrar por ação">
          <option value="">Todas as ações</option>
          {Object.entries(ACOES).map(([k, a]) => <option key={k} value={k}>{a.label}</option>)}
        </select>
        <select value={filtros.tipo} onChange={(e) => mudar("tipo", e.target.value)} aria-label="Filtrar por tipo">
          <option value="">Tudo</option>
          {Object.entries(TIPOS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}
        </select>
        <div className="aud-periodo">
          <CampoData value={filtros.desde} onChange={(v) => mudar("desde", v)} aria-label="Desde" />
          <span>até</span>
          <CampoData value={filtros.ate} onChange={(v) => mudar("ate", v)} aria-label="Até" />
        </div>
        {filtrando && <button type="button" className="btn-outline" onClick={() => setFiltros(FILTROS_VAZIOS)}>Limpar</button>}
      </div>

      {!semBackend && (
        carregando ? (
          <p className="empty-state">Carregando...</p>
        ) : registros.length === 0 ? (
          <p className="empty-state">{filtrando ? "Nenhum registro com esses filtros." : "Nenhum registro ainda."}</p>
        ) : (
          <>
            <p className="aud-contagem">{total} registro(s)</p>
            <div className="aud-lista">
              {registros.map((r) => {
                const acao = ACOES[r.acao] || { label: r.acao, cor: "#a1a1aa" };
                const temDetalhes = r.detalhes && Object.keys(r.detalhes).length > 0;
                return (
                  <div className="aud-item" key={r.id}>
                    <div className="aud-linha">
                      <span className="aud-quando">{quando(r.criado_em)}</span>
                      <span className="aud-acao" style={{ color: acao.cor, borderColor: `${acao.cor}55`, background: `${acao.cor}14` }}>
                        {acao.label}
                      </span>
                      <span className="aud-texto">
                        <strong>{nomeDe(r.usuario)}</strong> {r.descricao}
                      </span>
                      <span className="aud-tipo">{TIPOS[r.tipo] || r.tipo}</span>
                      {temDetalhes && (
                        <button type="button" className="link-btn" onClick={() => setAberto(aberto === r.id ? null : r.id)}>
                          {aberto === r.id ? "Fechar" : "Ver detalhes"}
                        </button>
                      )}
                    </div>
                    {aberto === r.id && (
                      <div className="aud-detalhes">
                        <Detalhes detalhes={r.detalhes} />
                        {r.ip && <span className="aud-ip">IP: {r.ip}</span>}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            {proxima && <button type="button" className="btn-outline aud-mais" onClick={carregarMais}>Carregar mais</button>}
          </>
        )
      )}
    </>
  );
}
