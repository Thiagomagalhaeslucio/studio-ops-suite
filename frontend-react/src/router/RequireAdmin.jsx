import { Navigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

// Telas só de Admin (ex.: Auditoria). Funcionário que abrir o link volta pro início.
export default function RequireAdmin({ children }) {
  const { user } = useAuth();
  if (user?.papel !== "admin") return <Navigate to="/" replace />;
  return children;
}
