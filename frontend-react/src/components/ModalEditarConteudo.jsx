import { useState } from "react";
import { api } from "../api/client";
import { CampoData, CampoHora, dataCompleta, horaCompleta } from "./CampoDataHora";
import CampoResponsavel from "./CampoResponsavel";
import GrupoOpcoes from "./GrupoOpcoes";
import { CANAIS, juntarCanais, lerCanais } from "../utils/veiculacao";
import "../pages/Clientes.css";
import "../pages/ClienteDetalhe.css";

/*
  Modal de edição de conteúdo (PATCH completo) + confirmação de apagar.
  Usado no calendário do cliente (ClienteDetalhe.jsx) e na visão geral
  (Conteudos.jsx). Faz as chamadas à API sozinho e avisa a tela por:
    onSalvo(conteudoAtualizado)  ·  onApagado(id)  ·  onFechar()

  Data de publicação é opcional: conteúdos que vêm da aprovação da
  captação nascem sem data e são editados pela visão geral.
*/

export const STATUS_LABEL = { rascunho: "Rascunho", em_aprovacao: "Em aprovação", ajuste: "Ajuste", aprovado: "Aprovado", programado: "Programado" };
const COR_STATUS = { rascunho: "#a1a1aa", em_aprovacao: "#fbbf24", ajuste: "#93c5fd", aprovado: "#4ade80", programado: "#c4b5fd" };
export const STATUS_OPTIONS = Object.entries(STATUS_LABEL).map(([key, label]) => ({ key, label, cor: COR_STATUS[key] }));
export const TURNO_OPTIONS = [
  { key: "", label: "Sem turno" },
  { key: "almoco", label: "🍽 Almoço" },
  { key: "janta", label: "🌙 Janta" },
];
export const FORMATO_OPTIONS = [
  { key: "", label: "Sem formato" },
  { key: "estatico", label: "Estático" },
  { key: "carrossel", label: "Carrossel" },
  { key: "reels", label: "Reels" },
  { key: "story", label: "Story" },
];

const ESTILO_SECUNDARIO = { background: "transparent", color: "var(--text-secondary)", border: "1px solid var(--border)" };
const VERMELHO = "#e5484d";

export default function ModalEditarConteudo({ conteudo, titulo = "Editar conteúdo", onFechar, onSalvo, onApagado }) {
  const [form, setForm] = useState(conteudo);
  const [salvando, setSalvando] = useState(false);
  const [confirmandoApagar, setConfirmandoApagar] = useState(false);
  const [apagando, setApagando] = useState(false);
  const [erro, setErro] = useState("");

  function atualizar(campo, valor) {
    setForm((f) => ({ ...f, [campo]: valor }));
  }

  async function salvar() {
    if (!form.tema?.trim()) {
      setErro("Informe o tema do conteúdo.");
      return;
    }
    if (!dataCompleta(form.data_publicacao) || !horaCompleta(form.hora_publicacao)) {
      setErro("Data ou hora de publicação incompleta. Use DD/MM/AAAA e HH:MM (24h).");
      return;
    }

    if (!dataCompleta(form.data_inicio) || !dataCompleta(form.data_entrega)) {
      setErro("Data de início ou de entrega incompleta. Use DD/MM/AAAA.");
      return;
    }
    if (form.data_inicio && form.data_entrega && form.data_entrega < form.data_inicio) {
      setErro("A entrega não pode ser antes do início.");
      return;
    }

    setSalvando(true);
    setErro("");
    try {
      const { data } = await api.patch(`/conteudos/${form.id}/`, {
        tema: form.tema,
        status: form.status,
        data_publicacao: form.data_publicacao || null,
        hora_publicacao: form.hora_publicacao || null,
        data_inicio: form.data_inicio || null,
        data_entrega: form.data_entrega || null,
        formato: form.formato || "",
        turno: form.turno || "",
        aviso: !!form.aviso,
        responsavel: form.responsavel ?? null,
        veiculacao: form.veiculacao || "",
        ...(form.ir_para_fila && !conteudo.na_fila ? { ir_para_fila: true } : {}),
      });
      onSalvo(data);
    } catch {
      setErro("Não foi possível salvar a edição.");
      setSalvando(false);
    }
  }

  async function apagar() {
    setApagando(true);
    setErro("");
    try {
      await api.delete(`/conteudos/${form.id}/`);
      onApagado(form.id);
    } catch {
      setErro("Não foi possível apagar o conteúdo.");
      setConfirmandoApagar(false);
      setApagando(false);
    }
  }

  if (confirmandoApagar) {
    return (
      <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget && !apagando) setConfirmandoApagar(false); }}>
        <div className="modal-box modal-box-small" style={{ maxWidth: 420 }}>
          <div className="modal-body" style={{ padding: "28px 24px 20px", textAlign: "center" }}>
            <div style={{ fontSize: 32, marginBottom: 12 }}>🗑️</div>
            <h3 style={{ margin: "0 0 8px", fontSize: 16 }}>Apagar conteúdo?</h3>
            <p style={{ margin: 0, fontSize: 13, color: "var(--text-secondary)" }}>
              Tem certeza que quer apagar <strong>{form.tema}</strong>? Essa ação não pode ser desfeita.
            </p>
          </div>
          <div className="modal-footer" style={{ justifyContent: "center", gap: 10 }}>
            <button className="btn-save" type="button" onClick={() => setConfirmandoApagar(false)} disabled={apagando} style={ESTILO_SECUNDARIO}>
              Cancelar
            </button>
            <button className="btn-save" type="button" onClick={apagar} disabled={apagando} style={{ background: VERMELHO, border: `1px solid ${VERMELHO}` }}>
              {apagando ? "Apagando..." : "Sim, apagar"}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) onFechar(); }}>
      <div className="modal-box modal-box-small">
        <div className="modal-header">
          <h3>{titulo}</h3>
          <button className="modal-close" aria-label="Fechar" onClick={onFechar}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
          </button>
        </div>
        <div className="modal-body">
          <div className="form-grid">
            <div className="form-field full">
              <label>Tema</label>
              <input type="text" value={form.tema || ""} onChange={(e) => atualizar("tema", e.target.value)} />
            </div>
            <div className="form-field">
              <label>Data de publicação</label>
              <CampoData value={form.data_publicacao || ""} onChange={(v) => atualizar("data_publicacao", v)} />
            </div>
            <div className="form-field">
              <label>Hora de publicação</label>
              <CampoHora value={form.hora_publicacao || ""} onChange={(v) => atualizar("hora_publicacao", v)} />
            </div>
            <div className="form-field">
              <label>Início do trabalho</label>
              <CampoData value={form.data_inicio || ""} onChange={(v) => atualizar("data_inicio", v)} />
            </div>
            <div className="form-field">
              <label>Entrega</label>
              <CampoData value={form.data_entrega || ""} onChange={(v) => atualizar("data_entrega", v)} />
              {!form.data_entrega && (
                <button type="button" className="btn-entregue" style={{ marginTop: 6 }} onClick={() => atualizar("data_entrega", new Date().toLocaleDateString("sv-SE"))}>Hoje</button>
              )}
            </div>
            <div className="form-field full">
              <label>Status</label>
              <GrupoOpcoes rotulo="Status" opcoes={STATUS_OPTIONS} valor={form.status || "rascunho"} onChange={(v) => atualizar("status", v)} />
            </div>
            <div className="form-field full">
              <label>Formato</label>
              <GrupoOpcoes rotulo="Formato" opcoes={FORMATO_OPTIONS} valor={form.formato || ""} onChange={(v) => atualizar("formato", v)} />
            </div>
            <div className="form-field full">
              <label>Onde vai ser publicado</label>
              <GrupoOpcoes multiplo rotulo="Veiculação" opcoes={CANAIS} valor={lerCanais(form.veiculacao)} onChange={(v) => atualizar("veiculacao", juntarCanais(v))} />
            </div>
            <div className="form-field full">
              <label>Turno</label>
              <GrupoOpcoes rotulo="Turno" opcoes={TURNO_OPTIONS} valor={form.turno || ""} onChange={(v) => atualizar("turno", v)} />
            </div>
            <div className="form-field full">
              <label>Responsável</label>
              <CampoResponsavel value={form.responsavel} onChange={(v) => atualizar("responsavel", v)} />
            </div>
            <div className="form-field full">
              <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                <input type="checkbox" checked={!!form.aviso} onChange={(e) => atualizar("aviso", e.target.checked)} style={{ width: "auto" }} />
                <span className="tag tag-aviso">⚠ AVISO</span> Destacar para toda a equipe
              </label>
            </div>
            <div className="form-field full">
              <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: conteudo.na_fila ? "default" : "pointer" }}>
                <input
                  type="checkbox"
                  checked={!!conteudo.na_fila || !!form.ir_para_fila}
                  disabled={!!conteudo.na_fila}
                  onChange={(e) => atualizar("ir_para_fila", e.target.checked)}
                  style={{ width: "auto" }}
                />
                {conteudo.na_fila ? "Já está na fila de edição" : "Ir para a fila de edição"}
              </label>
            </div>
          </div>
        </div>
        {erro && <p role="alert" style={{ color: VERMELHO, fontSize: 12.5, margin: "0 24px 12px" }}>{erro}</p>}
        <div className="modal-footer" style={{ justifyContent: "space-between" }}>
          <button
            className="btn-save"
            type="button"
            onClick={() => setConfirmandoApagar(true)}
            style={{ background: "transparent", color: VERMELHO, border: `1px solid ${VERMELHO}` }}
          >
            Apagar
          </button>
          <div style={{ display: "flex", gap: 8 }}>
            <button className="btn-save" type="button" onClick={onFechar} style={ESTILO_SECUNDARIO}>
              Cancelar
            </button>
            <button className="btn-save" type="button" onClick={salvar} disabled={salvando}>
              {salvando ? "Salvando..." : "Salvar"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
