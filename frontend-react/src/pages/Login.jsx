import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import "./Login.css";

/*
  Login único: o papel (admin/funcionário) vem do backend (campo `papel` do usuário).
*/
export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mostrarSenha, setMostrarSenha] = useState(false);
  const [erro, setErro] = useState("");
  const [carregando, setCarregando] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();

  async function handleSubmit(e) {
    e.preventDefault();
    setErro("");
    setCarregando(true);
    try {
      await login(email, password);
      navigate("/");
    } catch (err) {
      // 429 = conta bloqueada por erros de senha; o servidor diz quantos minutos faltam
      setErro(err?.response?.status === 429 && err.response.data?.detail ? err.response.data.detail : "E-mail ou senha inválidos.");
    } finally {
      setCarregando(false);
    }
  }

  return (
    <div className="login-screen">
      <div className="login-card">
        <div className="login-brand">
          <div className="logo">
            <img
              src="/assets/logo.png"
              alt="Logo da agência"
              onError={(e) => {
                e.currentTarget.remove();
              }}
            />
          </div>
          <h1>Lumen Studio</h1>
        </div>
        <p className="login-subtitle">Acesse sua conta para continuar</p>

        <form onSubmit={handleSubmit}>
          <div className="login-field">
            <label htmlFor="email">E-mail</label>
            <input
              id="email"
              type="email"
              placeholder="exemplo@nomedoapp.com.br"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>

          <div className="login-field">
            <div className="login-field-row">
              <label htmlFor="senha" style={{ marginBottom: 0 }}>Senha</label>
              <Link to="/esqueci-senha" className="login-forgot">Esqueceu a senha?</Link>
            </div>
            <div className="login-password-wrap" style={{ marginTop: 7 }}>
              <input
                id="senha"
                type={mostrarSenha ? "text" : "password"}
                placeholder="••••••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
              <button
                type="button"
                className="login-toggle-eye"
                aria-label="Mostrar senha"
                onClick={() => setMostrarSenha((v) => !v)}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7z" />
                  <circle cx="12" cy="12" r="3" />
                </svg>
              </button>
            </div>
          </div>

          {erro && <p className="login-erro">{erro}</p>}

          <button type="submit" className="login-submit-btn" disabled={carregando}>
            {carregando ? "Entrando..." : "Entrar"}
          </button>
        </form>

      </div>
    </div>
  );
}
