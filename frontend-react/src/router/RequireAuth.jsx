import { Navigate } from "react-router-dom";
import PopupTrocarSenha from "../components/PopupTrocarSenha";
import { useAuth } from "../context/AuthContext";

export default function RequireAuth({ children }) {
  const { user, loading } = useAuth();

  if (loading) return null; // ou um spinner, se preferirem
  if (!user) return <Navigate to="/login" replace />;

  // Senha temporária (cadastro novo): nada do sistema aparece até a pessoa escolher a definitiva.
  if (user.deve_trocar_senha) return <PopupTrocarSenha />;

  return children;
}
