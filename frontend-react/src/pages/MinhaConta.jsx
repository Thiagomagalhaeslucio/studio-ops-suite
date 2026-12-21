import { useState } from "react";
import { api } from "../api/client";
import { useAuth } from "../context/AuthContext";
import "./Clientes.css";
import "./ClienteDetalhe.css";
import "./Equipe.css";

/*
  Minha conta: cada pessoa troca a própria senha (POST /api/usuarios/trocar-senha/).
  O Admin também troca o e-mail de login (POST /api/usuarios/alterar-email/). Os dois pedem a senha atual.
*/
function mensagemErro(err, padrao) {
  const d = err?.response?.data;
  return d?.senha_atual?.[0] || d?.novo_email?.[0] || d?.nova_senha?.join(" ") || d?.detail || padrao;
}

function TrocarSenha() {
  const [form, setForm] = useState({ senha_atual: "", nova_senha: "", confirmar: "" });
  const [erro, setErro] = useState("");
  const [ok, setOk] = useState("");
  const [salvando, setSalvando] = useState(false);
  const mudar = (campo, valor) => setForm((f) => ({ ...f, [campo]: valor }));

  async function salvar(e) {
    e.preventDefault();
    setOk("");
    if (form.nova_senha !== form.confirmar) return setErro("A confirmação não é igual à senha nova.");
    setSalvando(true);
    setErro("");
    try {
      await api.post("/usuarios/trocar-senha/", { senha_atual: form.senha_atual, nova_senha: form.nova_senha });
      setForm({ senha_atual: "", nova_senha: "", confirmar: "" });
      setOk("Senha alterada.");
    } catch (err) {
      setErro(mensagemErro(err, "Não foi possível trocar a senha. Tente de novo."));
    } finally {
      setSalvando(false);
    }
  }

  return (
    <form onSubmit={salvar} className="equipe-lista" style={{ padding: 20, marginBottom: 20, maxWidth: 520 }}>
      <h3 style={{ margin: "0 0 14px" }}>Trocar senha</h3>
      <div className="form-grid">
        <div className="form-field full">
          <label htmlFor="conta-senha-atual">Senha atual*</label>
          <input id="conta-senha-atual" type="password" autoComplete="current-password" value={form.senha_atual} onChange={(e) => mudar("senha_atual", e.target.value)} required />
        </div>
        <div className="form-field full">
          <label htmlFor="conta-senha-nova">Senha nova*</label>
          <input id="conta-senha-nova" type="password" autoComplete="new-password" value={form.nova_senha} onChange={(e) => mudar("nova_senha", e.target.value)} required />
        </div>
        <div className="form-field full">
          <label htmlFor="conta-senha-conf">Repita a senha nova*</label>
          <input id="conta-senha-conf" type="password" autoComplete="new-password" value={form.confirmar} onChange={(e) => mudar("confirmar", e.target.value)} required />
        </div>
      </div>
      {erro && <p role="alert" style={{ color: "#e5484d", fontSize: 12.5, margin: "12px 0 0" }}>{erro}</p>}
      {ok && <p role="status" style={{ color: "var(--accent)", fontSize: 12.5, margin: "12px 0 0" }}>{ok}</p>}
      <button className="btn-save" type="submit" disabled={salvando} style={{ marginTop: 14 }}>
        {salvando ? "Salvando..." : "Salvar senha"}
      </button>
    </form>
  );
}

function TrocarEmail() {
  const { user, setUser } = useAuth();
  const [form, setForm] = useState({ novo_email: "", senha_atual: "" });
  const [erro, setErro] = useState("");
  const [ok, setOk] = useState("");
  const [salvando, setSalvando] = useState(false);
  const mudar = (campo, valor) => setForm((f) => ({ ...f, [campo]: valor }));

  async function salvar(e) {
    e.preventDefault();
    setOk("");
    setSalvando(true);
    setErro("");
    try {
      const { data } = await api.post("/usuarios/alterar-email/", { novo_email: form.novo_email.trim(), senha_atual: form.senha_atual });
      setUser({ ...user, email: data.email });
      setForm({ novo_email: "", senha_atual: "" });
      setOk("E-mail alterado. Use o novo endereço no próximo login.");
    } catch (err) {
      setErro(mensagemErro(err, "Não foi possível trocar o e-mail. Tente de novo."));
    } finally {
      setSalvando(false);
    }
  }

  return (
    <form onSubmit={salvar} className="equipe-lista" style={{ padding: 20, marginBottom: 20, maxWidth: 520 }}>
      <h3 style={{ margin: "0 0 4px" }}>E-mail de login</h3>
      <p style={{ fontSize: 13, color: "var(--text-secondary)", margin: "0 0 14px" }}>Atual: {user.email}</p>
      <div className="form-grid">
        <div className="form-field full">
          <label htmlFor="conta-email-novo">Novo e-mail*</label>
          <input id="conta-email-novo" type="email" autoComplete="email" value={form.novo_email} onChange={(e) => mudar("novo_email", e.target.value)} required />
        </div>
        <div className="form-field full">
          <label htmlFor="conta-email-senha">Senha atual*</label>
          <input id="conta-email-senha" type="password" autoComplete="current-password" value={form.senha_atual} onChange={(e) => mudar("senha_atual", e.target.value)} required />
        </div>
      </div>
      {erro && <p role="alert" style={{ color: "#e5484d", fontSize: 12.5, margin: "12px 0 0" }}>{erro}</p>}
      {ok && <p role="status" style={{ color: "var(--accent)", fontSize: 12.5, margin: "12px 0 0" }}>{ok}</p>}
      <button className="btn-save" type="submit" disabled={salvando} style={{ marginTop: 14 }}>
        {salvando ? "Salvando..." : "Salvar e-mail"}
      </button>
    </form>
  );
}

export default function MinhaConta() {
  const { user } = useAuth();
  return (
    <>
      <div className="topbar">
        <div>
          <h2>Minha conta</h2>
          <p>{user.first_name} {user.last_name} · {user.email}</p>
        </div>
      </div>
      {user.papel === "admin" && <TrocarEmail />}
      <TrocarSenha />
    </>
  );
}
