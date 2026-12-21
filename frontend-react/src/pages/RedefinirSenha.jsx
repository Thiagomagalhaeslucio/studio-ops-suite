import axios from "axios";
import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import "./Login.css";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000/api";

/*
  Abre pelo link do e-mail: /redefinir-senha?uid=...&token=...
  POST /api/auth/senha/redefinir/ { uid, token, nova_senha }. Axios puro (rota pública).
*/
export default function RedefinirSenha() {
  const [params] = useSearchParams();
  const uid = params.get("uid");
  const token = params.get("token");
  const [senha, setSenha] = useState("");
  const [confirmacao, setConfirmacao] = useState("");
  const [mostrarSenha, setMostrarSenha] = useState(false);
  const [erro, setErro] = useState("");
  const [pronto, setPronto] = useState(false);
  const [carregando, setCarregando] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setErro("");
    if (senha !== confirmacao) {
      setErro("As senhas não são iguais.");
      return;
    }
    setCarregando(true);
    try {
      await axios.post(`${API_URL}/auth/senha/redefinir/`, { uid, token, nova_senha: senha });
      setPronto(true);
    } catch (err) {
      const d = err.response?.data;
      if (err.response?.status === 429) setErro("Muitas tentativas. Tente de novo mais tarde.");
      else if (d?.nova_senha) setErro(d.nova_senha.join(" "));
      else if (d?.detail) setErro(d.detail);
      else setErro("Não foi possível redefinir a senha.");
    } finally {
      setCarregando(false);
    }
  }

  return (
    <div className="login-screen">
      <div className="login-card">
        <div className="login-brand">
          <Link to="/login" className="login-brand-link" aria-label="Lumen Studio: ir para o login">
            <div className="logo">
              <img
                src="/assets/logo.png"
                alt="Logo da Lumen Studio"
                onError={(e) => { e.currentTarget.remove(); }}
              />
            </div>
            <h1>Lumen Studio</h1>
          </Link>
        </div>
        <p className="login-subtitle">Criar nova senha</p>

        {!uid || !token ? (
          <>
            <p className="login-erro">Link inválido. Peça um novo link de recuperação.</p>
            <p className="login-footer-text"><Link to="/esqueci-senha">Pedir novo link</Link></p>
          </>
        ) : pronto ? (
          <>
            <p className="login-subtitle">Senha alterada! Já pode entrar com a nova senha.</p>
            <p className="login-footer-text"><Link to="/login">Ir para o login</Link></p>
          </>
        ) : (
          <form onSubmit={handleSubmit}>
            <div className="login-field">
              <label htmlFor="nova-senha">Nova senha</label>
              <input
                id="nova-senha"
                type={mostrarSenha ? "text" : "password"}
                value={senha}
                onChange={(e) => setSenha(e.target.value)}
                autoComplete="new-password"
                required
              />
            </div>
            <div className="login-field">
              <label htmlFor="confirmacao">Repita a nova senha</label>
              <input
                id="confirmacao"
                type={mostrarSenha ? "text" : "password"}
                value={confirmacao}
                onChange={(e) => setConfirmacao(e.target.value)}
                autoComplete="new-password"
                required
              />
            </div>
            <label className="tabela-opcao" style={{ marginBottom: 12 }}>
              <input type="checkbox" checked={mostrarSenha} onChange={(e) => setMostrarSenha(e.target.checked)} />
              Mostrar senha
            </label>

            {erro && <p className="login-erro">{erro}</p>}

            <button type="submit" className="login-submit-btn" disabled={carregando}>
              {carregando ? "Salvando..." : "Salvar nova senha"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
