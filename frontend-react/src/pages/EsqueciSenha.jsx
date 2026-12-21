import axios from "axios";
import { useState } from "react";
import { Link } from "react-router-dom";
import "./Login.css";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000/api";

/*
  Pede o e-mail de recuperação (POST /api/auth/senha/esqueci/).
  Usa axios puro (como o login): rota pública, não pode mandar token antigo.
  O backend sempre responde 200, então a mensagem de sucesso não revela se o e-mail existe.
*/
export default function EsqueciSenha() {
  const [email, setEmail] = useState("");
  const [enviado, setEnviado] = useState(false);
  const [erro, setErro] = useState("");
  const [carregando, setCarregando] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setErro("");
    setCarregando(true);
    try {
      await axios.post(`${API_URL}/auth/senha/esqueci/`, { email });
      setEnviado(true);
    } catch (err) {
      setErro(
        err.response?.status === 429
          ? "Muitos pedidos seguidos. Tente de novo daqui a 1 hora."
          : "Não foi possível enviar agora. Tente de novo.",
      );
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
        <p className="login-subtitle">Recuperar senha</p>

        {enviado ? (
          <>
            <p className="login-subtitle">
              Se esse e-mail estiver cadastrado, você vai receber um link para criar uma nova senha.
            </p>
            <p className="login-footer-text"><Link to="/login">Voltar para o login</Link></p>
          </>
        ) : (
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

            {erro && <p className="login-erro">{erro}</p>}

            <button type="submit" className="login-submit-btn" disabled={carregando}>
              {carregando ? "Enviando..." : "Enviar link"}
            </button>
            <p className="login-footer-text"><Link to="/login">Voltar para o login</Link></p>
          </form>
        )}
      </div>
    </div>
  );
}
