import { useState } from "react";
import { api } from "../api/client";
import { useAuth } from "../context/AuthContext";
import "../pages/Clientes.css";
import "../pages/ClienteDetalhe.css";

/*
  Primeiro acesso (POST /api/usuarios/trocar-senha/): a conta foi criada pelo Admin com uma senha
  temporária enviada por e-mail. Sem fechar nem cancelar; só sai dali trocando a senha ou saindo da conta.
  O backend também bloqueia (403) o resto da API enquanto `deve_trocar_senha` for true.
*/
export default function PopupTrocarSenha() {
  const { user, setUser, logout } = useAuth();
  const [form, setForm] = useState({ senha_atual: "", nova_senha: "", confirmar: "" });
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  const mudar = (campo, valor) => setForm((f) => ({ ...f, [campo]: valor }));

  async function salvar(e) {
    e.preventDefault();
    if (form.nova_senha !== form.confirmar) return setErro("A confirmação não é igual à senha nova.");
    setSalvando(true);
    setErro("");
    try {
      await api.post("/usuarios/trocar-senha/", { senha_atual: form.senha_atual, nova_senha: form.nova_senha });
      setUser({ ...user, deve_trocar_senha: false });
    } catch (err) {
      const d = err?.response?.data;
      setErro(
        d?.senha_atual?.[0] || d?.nova_senha?.join(" ") || d?.detail || "Não foi possível trocar a senha. Tente de novo.",
      );
      setSalvando(false);
    }
  }

  return (
    <div className="modal-overlay">
      <form className="modal-box modal-box-small" onSubmit={salvar} role="dialog" aria-modal="true" aria-labelledby="titulo-trocar-senha">
        <div className="modal-header">
          <h3 id="titulo-trocar-senha">Escolha a sua senha</h3>
        </div>
        <div className="modal-body">
          <p style={{ fontSize: 13, color: "var(--text-secondary)", margin: "0 0 14px" }}>
            Olá, {user.first_name || "tudo bem"}! Para continuar, troque a senha temporária que chegou no seu e-mail por uma senha só sua.
          </p>
          <div className="form-grid">
            <div className="form-field full">
              <label htmlFor="senha-atual">Senha temporária (do e-mail)*</label>
              <input id="senha-atual" type="password" autoComplete="current-password" value={form.senha_atual} onChange={(e) => mudar("senha_atual", e.target.value)} autoFocus required />
            </div>
            <div className="form-field full">
              <label htmlFor="senha-nova">Senha nova*</label>
              <input id="senha-nova" type="password" autoComplete="new-password" value={form.nova_senha} onChange={(e) => mudar("nova_senha", e.target.value)} required />
            </div>
            <div className="form-field full">
              <label htmlFor="senha-confirmar">Repita a senha nova*</label>
              <input id="senha-confirmar" type="password" autoComplete="new-password" value={form.confirmar} onChange={(e) => mudar("confirmar", e.target.value)} required />
            </div>
          </div>
        </div>
        {erro && <p role="alert" style={{ color: "#e5484d", fontSize: 12.5, margin: "0 24px 12px" }}>{erro}</p>}
        <div className="modal-footer">
          <button className="btn-save" type="button" onClick={logout} style={{ background: "transparent", color: "var(--text-secondary)", border: "1px solid var(--border)" }}>
            Sair
          </button>
          <button className="btn-save" type="submit" disabled={salvando}>
            {salvando ? "Salvando..." : "Salvar senha"}
          </button>
        </div>
      </form>
    </div>
  );
}
