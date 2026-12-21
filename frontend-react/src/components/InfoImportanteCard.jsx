import { useState } from "react";
import { api } from "../api/client";
import { IconeLapis } from "./Icones";

/*
  Card de uma "Informação Importante" 🔒 (aba só de Admin no cliente).
  Edita no próprio card (PATCH) e apaga com confirmação (DELETE) em
  /api/clientes/informacoes-importantes/{id}/. Avisa a tela por
  onAtualizada(info) / onApagada(id).
*/
export default function InfoImportanteCard({ info, onAtualizada, onApagada }) {
  const [modo, setModo] = useState("ver"); // ver | editar | confirmar-apagar
  const [form, setForm] = useState({ titulo: info.titulo, texto: info.texto });
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");

  async function salvar() {
    if (!form.titulo.trim()) {
      setErro("O título não pode ficar vazio.");
      return;
    }
    setOcupado(true);
    setErro("");
    try {
      const { data } = await api.patch(`/clientes/informacoes-importantes/${info.id}/`, form);
      onAtualizada(data);
      setModo("ver");
    } catch {
      setErro("Não foi possível salvar.");
    } finally {
      setOcupado(false);
    }
  }

  async function apagar() {
    setOcupado(true);
    setErro("");
    try {
      await api.delete(`/clientes/informacoes-importantes/${info.id}/`);
      onApagada(info.id);
    } catch {
      setErro("Não foi possível apagar.");
      setOcupado(false);
    }
  }

  if (modo === "editar") {
    return (
      <div className="info-card info-card-editando">
        <input
          type="text"
          value={form.titulo}
          onChange={(e) => setForm((f) => ({ ...f, titulo: e.target.value }))}
          aria-label="Título"
          autoFocus
        />
        <textarea value={form.texto} onChange={(e) => setForm((f) => ({ ...f, texto: e.target.value }))} aria-label="Texto" />
        {erro && <span className="info-erro">{erro}</span>}
        <div className="info-acoes">
          <button type="button" className="btn-outline" onClick={() => { setForm({ titulo: info.titulo, texto: info.texto }); setErro(""); setModo("ver"); }} disabled={ocupado}>
            Cancelar
          </button>
          <button type="button" className="btn-primary" onClick={salvar} disabled={ocupado}>
            {ocupado ? "Salvando..." : "Salvar"}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="info-card">
      <div className="info-card-topo">
        <h4>{info.titulo}</h4>
        {modo === "ver" && (
          <div className="info-botoes">
            <button type="button" className="icon-btn" aria-label={`Editar ${info.titulo}`} title="Editar" onClick={() => setModo("editar")}>
              <IconeLapis tamanho={13} />
            </button>
            <button type="button" className="icon-btn" aria-label={`Apagar ${info.titulo}`} title="Apagar" onClick={() => setModo("confirmar-apagar")}>
              ✕
            </button>
          </div>
        )}
      </div>
      <p>{info.texto}</p>
      <div className="meta">{info.criado_em ? new Date(info.criado_em).toLocaleDateString("pt-BR") : ""}</div>
      {modo === "confirmar-apagar" && (
        <div className="info-confirmar">
          <span>Apagar esta informação? Não dá para desfazer.</span>
          <button type="button" className="btn-outline" onClick={() => setModo("ver")} disabled={ocupado}>Cancelar</button>
          <button type="button" className="btn-perigo" onClick={apagar} disabled={ocupado}>{ocupado ? "Apagando..." : "Sim, apagar"}</button>
        </div>
      )}
      {erro && <span className="info-erro">{erro}</span>}
    </div>
  );
}
