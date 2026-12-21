import { useEffect, useState } from "react";
import { api, buscarTodos } from "../api/client";
import { CampoData, dataCompleta } from "./CampoDataHora";
import { useAuth } from "../context/AuthContext";
import "../pages/Clientes.css";

/*
  Modal de cadastro de cliente — cria (cliente = null) ou edita (cliente = objeto
  vindo da API). Usado na grade de Clientes e na página do cliente.

  Abas e onde cada uma salva:
  - Básico       -> POST /api/clientes/ ou PATCH /api/clientes/{id}/ (com `whatsapps`)
  - Redes        -> mesmo POST/PATCH, campo `redes` (o backend aceita aninhado)
  - Contrato 🔒   -> /api/clientes/contratos/ (só Admin; um contrato por cliente)
  - Visualização 🔒 -> /api/clientes/visibilidades/ (só Admin; um registro por cliente)

  Na edição, WhatsApps e redes vão COM o `id` que vieram da API: o backend
  atualiza os existentes, cria os sem `id` e apaga os que não vierem na lista.

  Excluir cliente (só Admin, R7): DELETE /api/clientes/{id}/ faz exclusão
  SUAVE (cliente vai pra Lixeira por 60 dias). O botão só é liberado quando o
  cliente vem com o campo `excluido_em` — sinal de que o backend já tem a
  exclusão suave. Antes disso, o DELETE apagaria o cliente e tudo dele de vez.
*/

const TABS = [
  { id: "basico", label: "Básico" },
  { id: "redes", label: "Redes" },
  { id: "contrato", label: "Contrato" },
  { id: "visualizacao", label: "Visualização" },
];

const REDES = [
  { key: "instagram", nome: "Instagram", desc: "@ do perfil do cliente", placeholder: "@username", bg: "linear-gradient(135deg,#f58529,#dd2a7b,#8134af,#515bd4)" },
  { key: "google_meu_negocio", nome: "Google Meu Negócio", desc: "Link do perfil no Google", placeholder: "URL do perfil", bg: "#1c1c22" },
  { key: "ifood", nome: "iFood", desc: "Link da loja no iFood", placeholder: "URL da loja", bg: "#ea1d2c" },
  { key: "cardapio_digital", nome: "Cardápio Digital", desc: "Link do cardápio online", placeholder: "URL do cardápio", bg: "#f97316" },
];

const CLIENTE_INICIAL = {
  nome: "", apelido: "", segmento: "", status: "ativo", whatsapps: [], email: "",
  cpf_cnpj: "", estado: "", cidade: "", origem: "", fuso_horario: "America/Sao_Paulo",
  // "Programação automática (beta)" saiu da tela (12/10/2026): não tinha função.
  // O campo continua no backend com o padrão false.
};

const CONTRATO_INICIAL = { id: null, valor: "", inicio: "", fim: "", arquivo_url: "" };
const VISIBILIDADE_INICIAL = { id: null, tipo: "todos", usuarios: [] };

const formatarTelefone = (valor) => {
  const digits = valor.replace(/\D/g, "").slice(0, 11);
  if (digits.length <= 2) return digits;
  if (digits.length <= 7) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
};

const formatarCpfCnpj = (valor) => {
  const digits = valor.replace(/\D/g, "").slice(0, 14);
  if (digits.length <= 11) {
    if (digits.length <= 3) return digits;
    if (digits.length <= 6) return `${digits.slice(0, 3)}.${digits.slice(3)}`;
    if (digits.length <= 9) return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6)}`;
    return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
  }
  if (digits.length <= 12) return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8)}`;
  return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-${digits.slice(12)}`;
};

const emailValido = (valor) => /^\S+@\S+\.\S+$/.test(valor.trim());

// O campo `link` da API é URL. No Instagram o usuário digita "@perfil".
function redeParaLink(rede, texto) {
  const t = texto.trim();
  if (!t) return "";
  if (rede === "instagram" && !/^https?:\/\//i.test(t)) return `https://instagram.com/${t.replace(/^@/, "")}`;
  return /^https?:\/\//i.test(t) ? t : `https://${t}`;
}

function linkParaTexto(rede, link) {
  if (rede !== "instagram") return link;
  const m = /^https?:\/\/(www\.)?instagram\.com\/([^/?#]+)/i.exec(link);
  return m ? `@${m[2]}` : link;
}

// O Cardápio Digital aceita vários links (lista `cardapios`); as outras redes têm um só.
function redesParaPayload(redes, cardapios) {
  const unicas = REDES.filter((r) => r.key !== "cardapio_digital" && redes[r.key]?.texto?.trim()).map((r) => ({
    ...(redes[r.key].id ? { id: redes[r.key].id } : {}),
    rede: r.key,
    link: redeParaLink(r.key, redes[r.key].texto),
  }));
  const links = cardapios.filter((c) => c.texto.trim()).map((c) => ({
    ...(c.id ? { id: c.id } : {}),
    rede: "cardapio_digital",
    link: redeParaLink("cardapio_digital", c.texto),
  }));
  return [...unicas, ...links];
}

function redesDoCliente(cliente) {
  return Object.fromEntries(
    (cliente?.redes || [])
      .filter((r) => r.rede !== "cardapio_digital")
      .map((r) => [r.rede, { id: r.id, texto: linkParaTexto(r.rede, r.link) }]),
  );
}

function cardapiosDoCliente(cliente) {
  const lista = (cliente?.redes || []).filter((r) => r.rede === "cardapio_digital").map((r) => ({ id: r.id, texto: r.link }));
  return lista.length ? lista : [{ id: null, texto: "" }];
}

function clienteParaForm(cliente) {
  const form = { ...CLIENTE_INICIAL };
  Object.keys(CLIENTE_INICIAL).forEach((campo) => {
    if (cliente[campo] !== null && cliente[campo] !== undefined) form[campo] = cliente[campo];
  });
  form.whatsapps = (cliente.whatsapps || []).map((w) => ({ ...w }));
  return form;
}

function mensagemDeErro(err, padrao) {
  const detalhe = err?.response?.data;
  if (detalhe && typeof detalhe === "object") {
    return Object.entries(detalhe).map(([k, v]) => `${k}: ${typeof v === "object" ? JSON.stringify(v) : v}`).join(" — ");
  }
  return padrao;
}

export default function ModalCliente({ cliente = null, onFechar, onSalvo, onExcluido }) {
  const { user } = useAuth();
  const isAdmin = user?.papel === "admin" || user?.is_admin;
  const [clienteId, setClienteId] = useState(cliente?.id ?? null);
  const [aba, setAba] = useState("basico");
  const [form, setForm] = useState(() => (cliente ? clienteParaForm(cliente) : CLIENTE_INICIAL));
  // { instagram: { id, texto }, ... }
  const [redes, setRedes] = useState(() => redesDoCliente(cliente));
  const [cardapios, setCardapios] = useState(() => cardapiosDoCliente(cliente));
  const [contrato, setContrato] = useState(CONTRATO_INICIAL);
  const [visibilidade, setVisibilidade] = useState(VISIBILIDADE_INICIAL);
  const [usuarios, setUsuarios] = useState([]);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const [excluindo, setExcluindo] = useState(null); // null fechado · { texto, ocupado } confirmando
  const exclusaoSuave = !!cliente && Object.prototype.hasOwnProperty.call(cliente, "excluido_em");

  async function excluirCliente() {
    setExcluindo((e) => ({ ...e, ocupado: true }));
    try {
      await api.delete(`/clientes/${clienteId}/`);
      onExcluido?.(clienteId);
    } catch {
      setErro("Não foi possível excluir o cliente.");
      setExcluindo(null);
    }
  }

  // Na edição, contrato e visibilidade vêm de rotas próprias (só Admin).
  useEffect(() => {
    if (!cliente?.id || !isAdmin) return;
    api.get("/clientes/contratos/", { params: { cliente: cliente.id } })
      .then(({ data }) => {
        const c = (data.results ?? data)[0];
        if (c) setContrato({ id: c.id, valor: c.valor ?? "", inicio: c.inicio ?? "", fim: c.fim ?? "", arquivo_url: c.arquivo_url ?? "" });
      })
      .catch(() => {});
    api.get("/clientes/visibilidades/", { params: { cliente: cliente.id } })
      .then(({ data }) => {
        const v = (data.results ?? data)[0];
        if (v) setVisibilidade({ id: v.id, tipo: v.tipo, usuarios: v.usuarios || [] });
      })
      .catch(() => {});
  }, [cliente?.id, isAdmin]);

  useEffect(() => {
    if (aba !== "visualizacao" || usuarios.length) return;
    buscarTodos("/usuarios/").then(setUsuarios).catch(() => {});
  }, [aba, usuarios.length]);

  function atualizarCampo(campo, valor) {
    setForm((f) => ({ ...f, [campo]: valor }));
  }

  // WhatsApp é uma lista (múltiplos números por cliente, nenhum obrigatório).
  function adicionarWhatsapp() {
    setForm((f) => ({
      ...f,
      whatsapps: [...f.whatsapps, { numero: "", rotulo: "", principal: f.whatsapps.length === 0 }],
    }));
  }

  function atualizarWhatsapp(index, campo, valor) {
    setForm((f) => ({
      ...f,
      whatsapps: f.whatsapps.map((w, i) => (i === index ? { ...w, [campo]: valor } : w)),
    }));
  }

  function removerWhatsapp(index) {
    setForm((f) => ({ ...f, whatsapps: f.whatsapps.filter((_, i) => i !== index) }));
  }

  function alternarUsuarioVisivel(id) {
    setVisibilidade((v) => ({
      ...v,
      usuarios: v.usuarios.includes(id) ? v.usuarios.filter((u) => u !== id) : [...v.usuarios, id],
    }));
  }

  function validar() {
    if (!form.nome.trim()) return ["basico", "Informe o nome do cliente."];
    // E-mail e WhatsApp não são obrigatórios — só validamos o formato quando preenchidos.
    if (form.email.trim() && !emailValido(form.email)) return ["basico", "Informe um e-mail válido."];
    if (!form.cpf_cnpj.trim()) return ["basico", "Informe o CPF ou CNPJ do cliente."];
    if (form.whatsapps.find((w) => w.numero && w.numero.replace(/\D/g, "").length > 11)) {
      return ["basico", "Um dos números de WhatsApp excedeu o limite de 11 dígitos."];
    }
    if (form.cpf_cnpj.replace(/\D/g, "").length > 14) return ["basico", "CPF/CNPJ excedeu o limite de 14 dígitos."];
    if (!dataCompleta(contrato.inicio) || !dataCompleta(contrato.fim)) {
      return ["contrato", "Data de início ou fim do contrato incompleta. Use DD/MM/AAAA."];
    }
    return null;
  }

  async function salvarContrato(id) {
    const dados = {
      cliente: id,
      valor: contrato.valor || null,
      inicio: contrato.inicio || null,
      fim: contrato.fim || null,
      arquivo_url: contrato.arquivo_url,
    };
    if (contrato.id) {
      await api.patch(`/clientes/contratos/${contrato.id}/`, dados);
    } else if (contrato.valor || contrato.inicio || contrato.fim || contrato.arquivo_url) {
      const { data } = await api.post("/clientes/contratos/", dados);
      setContrato((c) => ({ ...c, id: data.id }));
    }
  }

  async function salvarVisibilidade(id) {
    const dados = { cliente: id, tipo: visibilidade.tipo, usuarios: visibilidade.tipo === "personalizado" ? visibilidade.usuarios : [] };
    if (visibilidade.id) {
      await api.patch(`/clientes/visibilidades/${visibilidade.id}/`, dados);
    } else if (visibilidade.tipo !== "todos") {
      // Sem registro = "todos" (padrão do model); só cria quando é personalizado.
      const { data } = await api.post("/clientes/visibilidades/", dados);
      setVisibilidade((v) => ({ ...v, id: data.id }));
    }
  }

  async function salvar() {
    const problema = validar();
    if (problema) {
      setAba(problema[0]);
      setErro(problema[1]);
      return;
    }
    setSalvando(true);
    setErro("");

    let salvo;
    try {
      const payload = {
        ...form,
        whatsapps: form.whatsapps
          .filter((w) => w.numero.trim())
          .map((w) => ({ ...w, numero: formatarTelefone(w.numero) })),
        cpf_cnpj: form.cpf_cnpj ? formatarCpfCnpj(form.cpf_cnpj) : "",
      };
      const dados = { ...payload, redes: redesParaPayload(redes, cardapios) };
      ({ data: salvo } = clienteId
        ? await api.patch(`/clientes/${clienteId}/`, dados)
        : await api.post("/clientes/", dados));
      setClienteId(salvo.id);
      setForm(clienteParaForm(salvo));
      setRedes(redesDoCliente(salvo));
      setCardapios(cardapiosDoCliente(salvo));
    } catch (err) {
      setErro(mensagemDeErro(err, "Não foi possível salvar o cliente."));
      setSalvando(false);
      return;
    }

    // Contrato e visibilidade: o cliente já está salvo; se falharem, avisa e
    // mantém o modal aberto (em modo edição) pra tentar de novo.
    const falhas = [];
    if (isAdmin) {
      try { await salvarContrato(salvo.id); } catch (err) { falhas.push(`contrato (${mensagemDeErro(err, "erro")})`); }
      try { await salvarVisibilidade(salvo.id); } catch (err) { falhas.push(`visualização (${mensagemDeErro(err, "erro")})`); }
    }
    setSalvando(false);
    onSalvo(salvo, { fechar: falhas.length === 0 });
    if (falhas.length) setErro(`Cliente salvo, mas não foi possível salvar: ${falhas.join("; ")}.`);
  }

  return (
    <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) onFechar(); }}>
      <div className="modal-box">
        <div className="modal-header">
          <h3>{clienteId ? `Editar cliente — ${form.nome || "sem nome"}` : "Novo Cliente"}</h3>
          <button className="modal-close" aria-label="Fechar" onClick={onFechar}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
          </button>
        </div>

        <div className="modal-tabs">
          {TABS.filter((t) => t.id !== "contrato" || isAdmin).map((t) => (
            <button key={t.id} className={`modal-tab${aba === t.id ? " active" : ""}`} onClick={() => setAba(t.id)}>
              {t.label}
            </button>
          ))}
        </div>

        <div className="modal-body">
          {aba === "basico" && (
            <div className="form-grid">
              <div className="form-field">
                <label>Nome*</label>
                <input type="text" placeholder="Ex: Empresa XYZ" value={form.nome} onChange={(e) => atualizarCampo("nome", e.target.value)} />
              </div>
              <div className="form-field">
                <label>@ da principal rede social</label>
                <input type="text" placeholder="@username" value={form.apelido} onChange={(e) => atualizarCampo("apelido", e.target.value)} />
              </div>
              <div className="form-field">
                <label>Segmento / Nicho</label>
                <input type="text" placeholder="Ex: Saúde e Bem-estar" value={form.segmento} onChange={(e) => atualizarCampo("segmento", e.target.value)} />
              </div>
              <div className="form-field">
                <label>Status</label>
                <select value={form.status} onChange={(e) => atualizarCampo("status", e.target.value)}>
                  <option value="ativo">Ativo</option>
                  <option value="inativo">Inativo</option>
                </select>
              </div>
              <div className="form-field full">
                <label>WhatsApp</label>
                {form.whatsapps.map((w, i) => (
                  <div key={w.id ?? `novo-${i}`} style={{ display: "flex", gap: 8, marginBottom: 8 }}>
                    <input
                      type="text"
                      placeholder="(11) 99999-9999"
                      maxLength={15}
                      value={w.numero}
                      onChange={(e) => atualizarWhatsapp(i, "numero", formatarTelefone(e.target.value))}
                    />
                    <input
                      type="text"
                      placeholder="Rótulo (ex: Comercial)"
                      value={w.rotulo}
                      onChange={(e) => atualizarWhatsapp(i, "rotulo", e.target.value)}
                    />
                    <button type="button" className="icon-btn" onClick={() => removerWhatsapp(i)} aria-label="Remover número">
                      ✕
                    </button>
                  </div>
                ))}
                <button type="button" className="link-btn" onClick={adicionarWhatsapp}>
                  + Adicionar número de WhatsApp
                </button>
              </div>
              <div className="form-field">
                <label>E-mail</label>
                <input type="email" placeholder="contato@empresa.com" value={form.email} onChange={(e) => atualizarCampo("email", e.target.value)} />
              </div>
              <div className="form-field">
                <label>CPF / CNPJ</label>
                <input
                  type="text"
                  placeholder="000.000.000-00"
                  required
                  maxLength={18}
                  value={form.cpf_cnpj}
                  onChange={(e) => atualizarCampo("cpf_cnpj", formatarCpfCnpj(e.target.value))}
                />
              </div>
              <div className="form-field">
                <label>Estado / Cidade</label>
                <div style={{ display: "flex", gap: 8 }}>
                  <input type="text" placeholder="SP" style={{ width: 70 }} value={form.estado} onChange={(e) => atualizarCampo("estado", e.target.value.toUpperCase().slice(0, 2))} />
                  <input type="text" placeholder="São Paulo" value={form.cidade} onChange={(e) => atualizarCampo("cidade", e.target.value)} />
                </div>
              </div>
              <div className="form-field">
                <label>Origem</label>
                <select value={form.origem} onChange={(e) => atualizarCampo("origem", e.target.value)}>
                  <option value="">Selecione</option>
                  <option value="Indicação">Indicação</option>
                  <option value="Parceria">Parceria</option>
                  <option value="Instagram">Instagram</option>
                  <option value="Google">Google</option>
                  <option value="Outro">Outro</option>
                </select>
              </div>
              <div className="form-field">
                <label>Fuso Horário</label>
                <select value={form.fuso_horario} onChange={(e) => atualizarCampo("fuso_horario", e.target.value)}>
                  <option value="America/Sao_Paulo">Brasília (GMT-3)</option>
                  <option value="America/Manaus">Manaus (GMT-4)</option>
                  <option value="America/Noronha">Fernando de Noronha (GMT-2)</option>
                </select>
              </div>
            </div>
          )}

          {aba === "redes" && (
            <div>
              {REDES.map((rede) => rede.key === "cardapio_digital" ? (
                <div className="network-row" key={rede.key}>
                  <div className="network-icon" style={{ background: rede.bg }}>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="4" /></svg>
                  </div>
                  <div className="network-info">
                    <div className="n-name">{rede.nome}</div>
                    <div className="n-desc">{rede.desc}</div>
                    <button
                      type="button"
                      className="link-btn"
                      onClick={() => setCardapios((l) => [...l, { id: null, texto: "" }])}
                    >
                      + Adicionar outra URL
                    </button>
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    {cardapios.map((c, i) => (
                      <div key={c.id ?? `novo-${i}`} style={{ display: "flex", gap: 6, alignItems: "center" }}>
                        <input
                          type="text"
                          placeholder={rede.placeholder}
                          value={c.texto}
                          onChange={(e) => setCardapios((l) => l.map((x, j) => (j === i ? { ...x, texto: e.target.value } : x)))}
                        />
                        {cardapios.length > 1 && (
                          <button
                            type="button"
                            className="icon-btn"
                            aria-label="Remover URL do cardápio"
                            onClick={() => setCardapios((l) => l.filter((_, j) => j !== i))}
                          >
                            ✕
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="network-row" key={rede.key}>
                  <div className="network-icon" style={{ background: rede.bg }}>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="4" /></svg>
                  </div>
                  <div className="network-info">
                    <div className="n-name">{rede.nome}</div>
                    <div className="n-desc">{rede.desc}</div>
                  </div>
                  <input
                    type="text"
                    placeholder={rede.placeholder}
                    value={redes[rede.key]?.texto || ""}
                    onChange={(e) => setRedes((r) => ({ ...r, [rede.key]: { ...r[rede.key], texto: e.target.value } }))}
                  />
                </div>
              ))}
              <p className="helper-text">Deixe em branco para remover a rede do cliente.</p>
            </div>
          )}

          {aba === "contrato" && (
            <div>
              <div className="form-grid">
                <div className="form-field">
                  <label>Valor Mensal (R$)</label>
                  <input type="text" placeholder="2500.00" value={contrato.valor} onChange={(e) => setContrato((c) => ({ ...c, valor: e.target.value }))} disabled={!isAdmin} />
                </div>
                <div className="form-field">
                  <label>Início</label>
                  <CampoData value={contrato.inicio} onChange={(v) => setContrato((c) => ({ ...c, inicio: v }))} disabled={!isAdmin} />
                </div>
                <div className="form-field">
                  <label>Fim</label>
                  <CampoData value={contrato.fim} onChange={(v) => setContrato((c) => ({ ...c, fim: v }))} disabled={!isAdmin} />
                </div>
                <div className="form-field full">
                  <label>URL do arquivo do contrato</label>
                  <input
                    type="url"
                    placeholder="URL do arquivo"
                    value={contrato.arquivo_url}
                    onChange={(e) => setContrato((c) => ({ ...c, arquivo_url: e.target.value }))}
                    disabled={!isAdmin}
                  />
                </div>
              </div>
            </div>
          )}

          {aba === "visualizacao" && (
            <div>
              {!isAdmin && <p className="helper-text">Só Admin pode mudar quem vê este cliente.</p>}
              <div
                className={`visibility-option${visibilidade.tipo === "todos" ? " selected" : ""}`}
                onClick={() => isAdmin && setVisibilidade((v) => ({ ...v, tipo: "todos" }))}
              >
                <div className="radio-dot" />
                <div className="visibility-text">
                  <div className="v-title">Todos os membros do workspace</div>
                  <div className="v-desc">Qualquer pessoa da equipe pode ver e acessar este cliente.</div>
                </div>
              </div>
              <div
                className={`visibility-option${visibilidade.tipo === "personalizado" ? " selected" : ""}`}
                onClick={() => isAdmin && setVisibilidade((v) => ({ ...v, tipo: "personalizado" }))}
              >
                <div className="radio-dot" />
                <div className="visibility-text">
                  <div className="v-title">Personalizado</div>
                  <div className="v-desc">Escolha manualmente quem pode ver este cliente.</div>
                </div>
              </div>
              {visibilidade.tipo === "personalizado" && (
                <div className="visibility-usuarios">
                  {usuarios.length === 0 ? (
                    <p className="helper-text">Carregando usuários...</p>
                  ) : (
                    usuarios.map((u) => (
                      <label key={u.id} className="visibility-usuario">
                        <input
                          type="checkbox"
                          checked={visibilidade.usuarios.includes(u.id)}
                          onChange={() => alternarUsuarioVisivel(u.id)}
                          disabled={!isAdmin}
                          style={{ width: "auto" }}
                        />
                        {`${u.first_name || ""} ${u.last_name || ""}`.trim() || u.email}
                        {u.papel === "admin" && <span className="helper-text"> (Admin)</span>}
                      </label>
                    ))
                  )}
                </div>
              )}
              <p className="helper-text">
                A escolha fica salva, mas a listagem de clientes ainda não aplica esse filtro (tarefa do backend #12).
              </p>
            </div>
          )}
        </div>

        {excluindo && (
          <div className="excluir-cliente">
            <strong>Excluir {form.nome}?</strong>
            <span>
              O cliente some das telas e fica na <b>Lixeira por 60 dias</b> (dá para restaurar). Depois disso ele é apagado de
              vez, junto com os conteúdos e as captações dele. Para confirmar, digite o nome do cliente:
            </span>
            <input
              type="text"
              value={excluindo.texto}
              onChange={(e) => setExcluindo((x) => ({ ...x, texto: e.target.value }))}
              placeholder={form.nome}
              autoFocus
            />
            <div className="excluir-acoes">
              <button type="button" className="btn-outline" onClick={() => setExcluindo(null)} disabled={excluindo.ocupado}>Cancelar</button>
              <button
                type="button"
                className="btn-perigo"
                onClick={excluirCliente}
                disabled={excluindo.ocupado || excluindo.texto.trim().toLowerCase() !== form.nome.trim().toLowerCase()}
              >
                {excluindo.ocupado ? "Excluindo..." : "Excluir cliente"}
              </button>
            </div>
          </div>
        )}

        <div className="modal-footer">
          {clienteId && isAdmin && !excluindo && (
            <button
              type="button"
              className="btn-excluir-cliente"
              onClick={() => setExcluindo({ texto: "", ocupado: false })}
              disabled={!exclusaoSuave}
              title={exclusaoSuave ? "Mandar para a Lixeira (60 dias)" : "Disponível quando o servidor tiver a exclusão segura (tarefa R7) — hoje excluir apagaria o cliente e tudo dele de vez"}
            >
              Excluir cliente
            </button>
          )}
          {erro && <span style={{ color: "#f87171", fontSize: 12.5 }}>{erro}</span>}
          <button className="btn-save" onClick={salvar} disabled={salvando}>
            {salvando ? "Salvando..." : "Salvar"}
          </button>
        </div>
      </div>
    </div>
  );
}
