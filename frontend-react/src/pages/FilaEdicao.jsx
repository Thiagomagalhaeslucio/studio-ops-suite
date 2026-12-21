import { useEffect, useMemo, useState } from "react";
import { api, buscarTodos, buscarClientes } from "../api/client";
import { CampoData, dataCompleta } from "../components/CampoDataHora";
import { IconeLapis } from "../components/Icones";
import { corDoCliente } from "../components/AvatarCliente";
import { useAuth } from "../context/AuthContext";
import "./Clientes.css";
import "./FilaEdicao.css";

/*
  Migrado de frontend/src/pages/fila_edicao.html.
  Sub-view dentro de Conteúdos.

  O protótipo agrupava os vídeos em "lotes de captação" com rótulo livre
  por cliente — isso não existe no backend (FilaEdicaoTag/ConteudoEdicao
  não têm conceito de lote). Aqui os itens ficam agrupados só por cliente,
  usando os dados reais de GET /api/fila-edicao/, /api/fila-edicao/tags/,
  /api/conteudos/, /api/clientes/ e /api/captacao/ (de qual captação o
  vídeo veio). Clicar na tag de status avança pra próxima tag (por ordem)
  e persiste via PATCH /api/fila-edicao/{id}/.

  Admin: o ✎ de cada vídeo abre um modal pra mudar tag, prioridade, prazo,
  editor e escrever anotação / marcar AVISO (`observacoes` e `aviso`,
  salvos pelo backend desde a R3).
*/


// Cor por tag da fila (nomes da migration fila_edicao/0003). Tag desconhecida = cinza.
const COR_TAG = {
  "Gravado mas não editado...": "#f59e0b",
  Editado: "#60a5fa",
  "Pronto!": "#22c55e",
  Atrasado: "#ef4444",
  "Não foi gravado.": "#8b8b93",
};
const corDaTag = (tag) => COR_TAG[tag?.nome] || "#8b8b93";

const PRIORIDADES = [
  { key: "baixa", label: "Baixa" },
  { key: "media", label: "Média" },
  { key: "alta", label: "Alta" },
  { key: "urgente", label: "Urgente" },
];
const PRIORIDADE_LABEL = Object.fromEntries(PRIORIDADES.map((p) => [p.key, p.label]));

const formatarData = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString("pt-BR");
const nomeUsuario = (u) => (u ? `${u.first_name || ""} ${u.last_name || ""}`.trim() || u.email : "");

// Quem cola "drive.google.com/..." sem o https:// não deve levar erro: completa o endereço.
const normalizarLink = (texto) => {
  const t = texto.trim();
  return t && !/^[a-z][a-z0-9+.-]*:/i.test(t) ? `https://${t}` : t;
};

function ModalItemFila({ item, tags, usuarios, captacao, onFechar, onSalvo }) {
  const [form, setForm] = useState({
    tag_edicao: item.tag_edicao,
    prioridade: item.prioridade || "media",
    prazo: item.prazo || "",
    editor_responsavel: item.editor_responsavel ?? "",
    observacoes: item.observacoes || "",
    link: item.link || "",
    aviso: !!item.aviso,
  });
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");

  const atualizar = (campo, valor) => setForm((f) => ({ ...f, [campo]: valor }));

  async function salvar() {
    if (!dataCompleta(form.prazo)) {
      setErro("Prazo incompleto. Use DD/MM/AAAA.");
      return;
    }
    setSalvando(true);
    setErro("");
    try {
      const { data } = await api.patch(`/fila-edicao/${item.id}/`, {
        tag_edicao: Number(form.tag_edicao),
        prioridade: form.prioridade,
        prazo: form.prazo || null,
        editor_responsavel: form.editor_responsavel ? Number(form.editor_responsavel) : null,
        observacoes: form.observacoes,
        link: normalizarLink(form.link),
        aviso: form.aviso,
      });
      onSalvo(data);
    } catch (e) {
      setErro(e.response?.data?.link ? "Link inválido. Cole o endereço completo (ex.: https://drive.google.com/...)." : "Não foi possível salvar as alterações.");
      setSalvando(false);
    }
  }

  return (
    <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) onFechar(); }}>
      <div className="modal-box" style={{ maxWidth: 560 }}>
        <div className="modal-header">
          <h3>{item.conteudo.tema}</h3>
          <button className="modal-close" aria-label="Fechar" onClick={onFechar}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
          </button>
        </div>
        <div className="modal-body">
          {captacao && (
            <div className="fila-captacao-info">
              <strong>Captação de {formatarData(captacao.data_captacao)}</strong>
              {captacao.responsavelNome && <> · por {captacao.responsavelNome}</>}
              {captacao.observacoes && <p>{captacao.observacoes}</p>}
            </div>
          )}
          <div className="form-grid">
            <div className="form-field">
              <label>Status na fila</label>
              <select value={form.tag_edicao} onChange={(e) => atualizar("tag_edicao", e.target.value)}>
                {tags.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
              </select>
            </div>
            <div className="form-field">
              <label>Prioridade</label>
              <select value={form.prioridade} onChange={(e) => atualizar("prioridade", e.target.value)}>
                {PRIORIDADES.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
              </select>
            </div>
            <div className="form-field">
              <label>Prazo</label>
              <CampoData value={form.prazo} onChange={(v) => atualizar("prazo", v)} />
            </div>
            <div className="form-field">
              <label>Editor responsável</label>
              <select value={form.editor_responsavel} onChange={(e) => atualizar("editor_responsavel", e.target.value)}>
                <option value="">Ninguém ainda</option>
                {usuarios.map((u) => <option key={u.id} value={u.id}>{nomeUsuario(u)}</option>)}
              </select>
            </div>
            <div className="form-field full">
              <label>Anotação</label>
              <textarea
                placeholder="Ex: usar a trilha nova; cliente pediu legenda maior..."
                value={form.observacoes}
                onChange={(e) => atualizar("observacoes", e.target.value)}
              />
            </div>
            <div className="form-field full">
              <label>Link</label>
              <input
                type="text"
                inputMode="url"
                placeholder="Ex: https://drive.google.com/... (pasta ou arquivo do vídeo)"
                value={form.link}
                onChange={(e) => atualizar("link", e.target.value)}
              />
            </div>
            <div className="form-field full">
              <label style={{ cursor: "pointer" }}>
                <input type="checkbox" checked={form.aviso} onChange={(e) => atualizar("aviso", e.target.checked)} style={{ width: "auto" }} />
                <span className="tag tag-aviso">⚠ AVISO</span> Destacar este vídeo para a equipe
              </label>
            </div>
          </div>
        </div>
        <div className="modal-footer">
          {erro && <span style={{ color: "#f87171", fontSize: 12.5 }}>{erro}</span>}
          <button className="btn-save" type="button" onClick={onFechar} style={{ background: "transparent", color: "var(--text-secondary)", border: "1px solid var(--border)" }}>
            Cancelar
          </button>
          <button className="btn-save" type="button" onClick={salvar} disabled={salvando}>
            {salvando ? "Salvando..." : "Salvar"}
          </button>
        </div>
      </div>
    </div>
  );
}

function KanbanFila({ tags, itens, clientesMap, usuariosMap, isAdmin, onMover, onEditar }) {
  const [arrastando, setArrastando] = useState(null);
  const [sobre, setSobre] = useState(null);

  return (
    <div className="kanban-fila">
      {tags.map((tag) => {
        const cor = corDaTag(tag);
        const cards = itens.filter((i) => i.tag_edicao === tag.id);
        return (
          <div
            key={tag.id}
            className={`kanban-col${sobre === tag.id ? " sobre" : ""}`}
            onDragOver={(e) => { if (isAdmin && arrastando) { e.preventDefault(); setSobre(tag.id); } }}
            onDragLeave={() => setSobre((a) => (a === tag.id ? null : a))}
            onDrop={(e) => {
              e.preventDefault();
              setSobre(null);
              if (arrastando) onMover(arrastando, tag.id);
              setArrastando(null);
            }}
          >
            <div className="kanban-col-head" style={{ borderTopColor: cor }}>
              <span className="sdot" style={{ background: cor }} />
              <strong>{tag.nome}</strong>
              <span className="kanban-count">{cards.length}</span>
            </div>
            <div className="kanban-cards">
              {cards.length === 0 && <p className="kanban-vazio">Nenhum vídeo</p>}
              {cards.map((item) => {
                const editor = usuariosMap[item.editor_responsavel];
                return (
                  <div
                    key={item.id}
                    className={`kanban-card${item.aviso ? " card-aviso" : ""}${isAdmin ? " arrastavel" : ""}`}
                    draggable={isAdmin}
                    onDragStart={() => setArrastando(item)}
                    onDragEnd={() => { setArrastando(null); setSobre(null); }}
                  >
                    <div className="kanban-card-topo">
                      <span className="kanban-card-tema">
                        {item.aviso && <span className="tag tag-aviso" style={{ marginRight: 6 }}>⚠ AVISO</span>}
                        {item.conteudo.tema}
                      </span>
                      {isAdmin && (
                        <button type="button" className="icon-btn" aria-label="Editar item da fila" title="Editar (admin)" onClick={() => onEditar(item)}>
                          <IconeLapis tamanho={14} />
                        </button>
                      )}
                    </div>
                    <span className="video-meta">{clientesMap[item.conteudo.cliente]?.nome || `Cliente #${item.conteudo.cliente}`}</span>
                    <span className="video-meta">
                      {editor ? <>Editor: {nomeUsuario(editor)}</> : "Sem editor"}
                      {item.prioridade && item.prioridade !== "media" && <> · {PRIORIDADE_LABEL[item.prioridade]}</>}
                    </span>
                    {item.prazo && <span className="video-prazo">Prazo: {formatarData(item.prazo)}</span>}
                    {item.link && (
                      <a className="video-link" href={item.link} target="_blank" rel="noopener noreferrer" title={item.link}>🔗 Abrir link</a>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default function FilaEdicao() {
  const { user } = useAuth();
  const isAdmin = user?.papel === "admin" || user?.is_admin;
  const [itens, setItens] = useState([]);
  const [tags, setTags] = useState([]);
  const [conteudosMap, setConteudosMap] = useState({});
  const [clientesMap, setClientesMap] = useState({});
  const [captacaoPorConteudo, setCaptacaoPorConteudo] = useState({});
  const [usuarios, setUsuarios] = useState([]);
  const [itemEmEdicao, setItemEmEdicao] = useState(null);
  const [filtros, setFiltros] = useState({ cliente: "", editor: "", prioridade: "", status: "" });
  const filtrando = Object.values(filtros).some(Boolean);
  const [visao, setVisao] = useState(() => {
    try { return localStorage.getItem("fila_visao") === "kanban" ? "kanban" : "lista"; } catch { return "lista"; }
  });
  const [abertos, setAbertos] = useState({}); // clientes com a lista de vídeos aberta (começa tudo fechado)
  const [carregando, setCarregando] = useState(true);
  const [carregandoItens, setCarregandoItens] = useState(true);
  const [erro, setErro] = useState("");

  // Sem filtro de status a fila só traz o que está em andamento (os "Pronto!" ficam de fora e
  // não pesam); escolhendo uma etapa, busca só os itens dela (inclusive o histórico de "Pronto!").
  useEffect(() => {
    let cancelado = false;
    setCarregandoItens(true);
    const params = filtros.status ? { tag_edicao: filtros.status } : { pronto: "false" };
    buscarTodos("/fila-edicao/", params)
      .then((fila) => { if (!cancelado) setItens(fila); })
      .catch(() => { if (!cancelado) setErro("Não foi possível carregar a fila de edição."); })
      .finally(() => { if (!cancelado) setCarregandoItens(false); });
    return () => { cancelado = true; };
  }, [filtros.status]);

  useEffect(() => {
    Promise.all([
      buscarTodos("/fila-edicao/tags/"),
      buscarTodos("/conteudos/"),
      buscarClientes(),
    ])
      .then(([tagsLista, conteudos, clientes]) => {
        setTags(tagsLista.sort((a, b) => a.ordem - b.ordem));
        const cMap = {};
        conteudos.forEach((c) => { cMap[c.id] = c; });
        setConteudosMap(cMap);
        const clMap = {};
        clientes.forEach((c) => { clMap[c.id] = c; });
        setClientesMap(clMap);
      })
      .catch(() => setErro("Não foi possível carregar a fila de edição."))
      .finally(() => setCarregando(false));

    // Extras (não bloqueiam a tela): de qual captação veio cada vídeo e lista de usuários.
    Promise.all([buscarTodos("/captacao/", { status: "aprovada" }), buscarTodos("/usuarios/")])
      .then(([sessoes, listaUsuarios]) => {
        setUsuarios(listaUsuarios);
        const porId = Object.fromEntries(listaUsuarios.map((u) => [u.id, u]));
        const porConteudo = {};
        sessoes.forEach((s) => (s.itens || []).forEach((i) => {
          if (i.conteudo) porConteudo[i.conteudo] = { ...s, responsavelNome: nomeUsuario(porId[s.responsavel]) };
        }));
        setCaptacaoPorConteudo(porConteudo);
      })
      .catch(() => {});
  }, []);

  function escolherVisao(v) {
    setVisao(v);
    try { localStorage.setItem("fila_visao", v); } catch { /* sem armazenamento: só não lembra */ }
  }

  const usuariosMap = useMemo(() => Object.fromEntries(usuarios.map((u) => [u.id, u])), [usuarios]);

  const prontoId = tags.find((t) => t.nome === "Pronto!")?.id;

  const grupos = useMemo(() => {
    const porCliente = {};
    itens.forEach((item) => {
      const conteudo = conteudosMap[item.conteudo];
      if (!conteudo) return;
      const clienteId = conteudo.cliente;
      if (filtros.cliente && String(clienteId) !== filtros.cliente) return;
      if (filtros.editor === "ninguem" ? item.editor_responsavel : filtros.editor && String(item.editor_responsavel) !== filtros.editor) return;
      if (filtros.prioridade && (item.prioridade || "media") !== filtros.prioridade) return;
      if (filtros.status && String(item.tag_edicao) !== filtros.status) return;
      if (!filtros.status && item.tag_edicao === prontoId) return;
      if (!porCliente[clienteId]) porCliente[clienteId] = [];
      porCliente[clienteId].push({ ...item, conteudo });
    });
    return porCliente;
  }, [itens, conteudosMap, filtros, prontoId]);

  async function moverParaTag(item, tagId) {
    if (!tagId || item.tag_edicao === tagId) return;
    const anterior = item.tag_edicao;
    setItens((prev) => prev.map((i) => (i.id === item.id ? { ...i, tag_edicao: tagId } : i)));
    try {
      await api.patch(`/fila-edicao/${item.id}/`, { tag_edicao: tagId });
    } catch {
      setItens((prev) => prev.map((i) => (i.id === item.id ? { ...i, tag_edicao: anterior } : i)));
      setErro("Não foi possível salvar a mudança de status — tente novamente.");
    }
  }

  function avancarTag(item) {
    const idxAtual = tags.findIndex((t) => t.id === item.tag_edicao);
    const proxima = tags[(idxAtual + 1) % tags.length];
    if (proxima) moverParaTag(item, proxima.id);
  }

  return (
    <>
      <div className="topbar">
        <div>
          <h2>Fila de Edições</h2>
          <p>Organize os vídeos captados por cliente e acompanhe o status de edição.</p>
        </div>
      </div>

      {erro && <div className="error-banner">{erro}</div>}

      <div className="fila-filtros">
        <select value={filtros.cliente} onChange={(e) => setFiltros((f) => ({ ...f, cliente: e.target.value }))} aria-label="Filtrar por cliente">
          <option value="">Todos os clientes</option>
          {Object.values(clientesMap).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
        </select>
        <select value={filtros.editor} onChange={(e) => setFiltros((f) => ({ ...f, editor: e.target.value }))} aria-label="Filtrar por editor">
          <option value="">Todos os editores</option>
          <option value="ninguem">Sem editor</option>
          {usuarios.map((u) => <option key={u.id} value={u.id}>{nomeUsuario(u)}</option>)}
        </select>
        <select value={filtros.prioridade} onChange={(e) => setFiltros((f) => ({ ...f, prioridade: e.target.value }))} aria-label="Filtrar por prioridade">
          <option value="">Todas as prioridades</option>
          {PRIORIDADES.map((pr) => <option key={pr.key} value={pr.key}>{pr.label}</option>)}
        </select>
        <select value={filtros.status} onChange={(e) => setFiltros((f) => ({ ...f, status: e.target.value }))} aria-label="Filtrar por status">
          <option value="">Em andamento</option>
          {tags.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
        </select>
        {filtrando && (
          <button type="button" className="btn-outline" onClick={() => setFiltros({ cliente: "", editor: "", prioridade: "", status: "" })}>
            Limpar filtros
          </button>
        )}
      </div>

      <div className="fila-visao" role="group" aria-label="Modo de visualização">
        <button type="button" className={visao === "lista" ? "ativo" : ""} aria-pressed={visao === "lista"} onClick={() => escolherVisao("lista")}>Lista</button>
        <button type="button" className={visao === "kanban" ? "ativo" : ""} aria-pressed={visao === "kanban"} onClick={() => escolherVisao("kanban")}>Kanban</button>
      </div>

      <div className="legend">
        {tags.map((t) => (
          <span className="item" key={t.id}><i className="swatch" style={{ background: corDaTag(t) }} />{t.nome}</span>
        ))}
      </div>

      {carregando || carregandoItens ? (
        <p className="empty-state">Carregando...</p>
      ) : Object.keys(grupos).length === 0 ? (
        <p className="empty-state">{filtrando ? "Nenhum vídeo com esses filtros." : "Nenhum vídeo na fila de edição no momento."}</p>
      ) : visao === "kanban" ? (
        <KanbanFila
          tags={tags}
          itens={Object.values(grupos).flat()}
          clientesMap={clientesMap}
          usuariosMap={usuariosMap}
          isAdmin={isAdmin}
          onMover={moverParaTag}
          onEditar={setItemEmEdicao}
        />
      ) : (
        Object.entries(grupos).map(([clienteId, videos]) => {
          const cliente = clientesMap[clienteId];
          const aberto = !!abertos[clienteId];
          const alternar = () => setAbertos((a) => ({ ...a, [clienteId]: !a[clienteId] }));
          return (
            <div className={`client-group${aberto ? " aberto" : ""}`} key={clienteId}>
              <div
                className="client-group-head"
                role="button"
                tabIndex={0}
                aria-expanded={aberto}
                aria-label={`${aberto ? "Recolher" : "Abrir"} a lista de ${cliente?.nome || "vídeos"}`}
                onClick={alternar}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); alternar(); } }}
              >
                <div className="client-avatar" style={{ background: corDoCliente(clienteId, cliente?.cor) }}>
                  {(cliente?.nome || "??").slice(0, 2).toUpperCase()}
                </div>
                <div>
                  <strong>{cliente?.nome || `Cliente #${clienteId}`}</strong>
                  <div className="client-meta">{videos.length} vídeo(s) na fila</div>
                </div>
                <svg className="client-chevron" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9" /></svg>
              </div>
              {aberto && <div className="video-list">
                {videos.map((item) => {
                  const tag = tags.find((t) => t.id === item.tag_edicao);
                  const cor = corDaTag(tag);
                  const captacao = captacaoPorConteudo[item.conteudo.id];
                  const editor = usuariosMap[item.editor_responsavel];
                  return (
                    <div className={`video-row${item.aviso ? " card-aviso" : ""}`} key={item.id}>
                      <span className="video-row-icon">
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polygon points="23 7 16 12 23 17 23 7" /><rect x="1" y="5" width="15" height="14" rx="2" /></svg>
                      </span>
                      <div className="video-info">
                        <span className="video-name">
                          {item.aviso && <span className="tag tag-aviso" style={{ marginRight: 6 }}>⚠ AVISO</span>}
                          {item.conteudo.tema}
                        </span>
                        <span className="video-meta">
                          {captacao && <>Captação de {formatarData(captacao.data_captacao)}</>}
                          {editor && <> · Editor: {nomeUsuario(editor)}</>}
                          {item.prioridade && item.prioridade !== "media" && <> · Prioridade {PRIORIDADE_LABEL[item.prioridade]}</>}
                        </span>
                        {item.observacoes && <span className="video-nota">📝 {item.observacoes}</span>}
                        {item.link && (
                          <a className="video-link" href={item.link} target="_blank" rel="noopener noreferrer" title={item.link}>
                            🔗 Abrir link
                          </a>
                        )}
                      </div>
                      {item.prazo && <span className="video-prazo">Prazo: {formatarData(item.prazo)}</span>}
                      <button
                        className="status-pill"
                        onClick={() => isAdmin && avancarTag(item)}
                        disabled={!isAdmin}
                        title={isAdmin ? "Clique para avançar para a próxima etapa" : "Só o Admin muda a etapa"}
                        style={{ background: `${cor}22`, color: cor }}
                      >
                        <span className="sdot" style={{ background: cor }} />
                        {tag?.nome || "—"}
                      </button>
                      {isAdmin && (
                        <button type="button" className="icon-btn" aria-label="Editar item da fila" title="Editar (admin)" onClick={() => setItemEmEdicao(item)}>
                          <IconeLapis tamanho={14} />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>}
            </div>
          );
        })
      )}

      {itemEmEdicao && (
        <ModalItemFila
          item={itemEmEdicao}
          tags={tags}
          usuarios={usuarios}
          captacao={captacaoPorConteudo[itemEmEdicao.conteudo.id]}
          onFechar={() => setItemEmEdicao(null)}
          onSalvo={(salvo) => {
            setItens((prev) => prev.map((i) => (i.id === salvo.id ? { ...i, ...salvo } : i)));
            setItemEmEdicao(null);
          }}
        />
      )}
    </>
  );
}
