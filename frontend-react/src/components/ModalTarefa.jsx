import { useEffect, useState } from "react";
import { api, buscarTodos, buscarClientes } from "../api/client";
import { CampoData, dataCompleta } from "./CampoDataHora";
import { nomeUsuario, useUsuarios } from "./CampoResponsavel";
import "../pages/Clientes.css";
import "../pages/ClienteDetalhe.css";

/*
  Criar/editar tarefa (só Admin) — POST /api/tarefas/ ou PATCH /api/tarefas/{id}/
  no formato do R8: { titulo, descricao, responsavel, cliente, prazo }.
  O backend gera a notificação pro responsável.
*/
export default function ModalTarefa({ tarefa = null, onFechar, onSalva }) {
  const usuarios = useUsuarios();
  const [clientes, setClientes] = useState([]);
  const [form, setForm] = useState({
    titulo: tarefa?.titulo || "",
    descricao: tarefa?.descricao || "",
    responsavel: tarefa?.responsavel ?? "",
    cliente: tarefa?.cliente ?? "",
    prazo: tarefa?.prazo || "",
  });
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");

  useEffect(() => {
    buscarClientes().then(setClientes).catch(() => {});
  }, []);

  const mudar = (campo, valor) => setForm((f) => ({ ...f, [campo]: valor }));

  async function salvar() {
    if (!form.titulo.trim()) return setErro("Escreva o título da tarefa.");
    if (!form.responsavel) return setErro("Escolha para quem é a tarefa.");
    if (!dataCompleta(form.prazo)) return setErro("Prazo incompleto. Use DD/MM/AAAA.");
    setSalvando(true);
    setErro("");
    const dados = {
      titulo: form.titulo.trim(),
      descricao: form.descricao,
      responsavel: Number(form.responsavel),
      cliente: form.cliente ? Number(form.cliente) : null,
      prazo: form.prazo || null,
    };
    try {
      const { data } = tarefa ? await api.patch(`/tarefas/${tarefa.id}/`, dados) : await api.post("/tarefas/", dados);
      onSalva(data);
    } catch (err) {
      setErro(err?.response?.status === 404 ? "As tarefas ainda estão sendo preparadas no servidor (R8)." : "Não foi possível salvar a tarefa.");
      setSalvando(false);
    }
  }

  return (
    <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) onFechar(); }}>
      <div className="modal-box modal-box-small">
        <div className="modal-header">
          <h3>{tarefa ? "Editar tarefa" : "Nova tarefa"}</h3>
          <button className="modal-close" aria-label="Fechar" onClick={onFechar}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
          </button>
        </div>
        <div className="modal-body">
          <div className="form-grid">
            <div className="form-field full">
              <label>Título*</label>
              <input type="text" value={form.titulo} onChange={(e) => mudar("titulo", e.target.value)} placeholder="Ex: Editar o vídeo da calabresa" autoFocus />
            </div>
            <div className="form-field">
              <label>Para quem*</label>
              <select value={form.responsavel} onChange={(e) => mudar("responsavel", e.target.value)}>
                <option value="">Escolha a pessoa</option>
                {usuarios.filter((u) => u.is_active !== false).map((u) => (
                  <option key={u.id} value={u.id}>{nomeUsuario(u)}{u.papel === "admin" ? " (Admin)" : ""}</option>
                ))}
              </select>
            </div>
            <div className="form-field">
              <label>Prazo</label>
              <CampoData value={form.prazo} onChange={(v) => mudar("prazo", v)} />
            </div>
            <div className="form-field full">
              <label>Cliente (opcional)</label>
              <select value={form.cliente} onChange={(e) => mudar("cliente", e.target.value)}>
                <option value="">Nenhum</option>
                {clientes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
              </select>
            </div>
            <div className="form-field full">
              <label>Descrição</label>
              <textarea value={form.descricao} onChange={(e) => mudar("descricao", e.target.value)} placeholder="Detalhes do que precisa ser feito..." />
            </div>
          </div>
        </div>
        {erro && <p role="alert" style={{ color: "#e5484d", fontSize: 12.5, margin: "0 24px 12px" }}>{erro}</p>}
        <div className="modal-footer">
          <button className="btn-save" type="button" onClick={onFechar} style={{ background: "transparent", color: "var(--text-secondary)", border: "1px solid var(--border)" }}>
            Cancelar
          </button>
          <button className="btn-save" type="button" onClick={salvar} disabled={salvando}>
            {salvando ? "Salvando..." : tarefa ? "Salvar" : "Criar tarefa"}
          </button>
        </div>
      </div>
    </div>
  );
}
