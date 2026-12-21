import { useEffect, useState } from "react";
import { Link, Outlet, useLocation } from "react-router-dom";
import Sidebar from "../components/Sidebar";
import "./AppLayout.css";

/*
  Esse componente é o "template.html" que vocês pediam: em vez de copiar a
  sidebar + wrapper em cada página nova, toda página interna vira uma rota
  filha desse layout (ver router/index.jsx) e só precisa se preocupar com o
  próprio conteúdo, renderizado no lugar do <Outlet />.

  Pra criar uma página nova:
    1. Criar o componente em src/pages/NovaPagina.jsx (só o conteúdo, sem sidebar)
    2. Registrar a rota em src/router/index.jsx dentro de <Route element={<AppLayout />}>
  Isso é o que faz o "meu amigo mexe numa página sem afetar as outras" funcionar:
  cada página é isolada, e a casca (sidebar/topbar) só é editada nesse arquivo.
*/
export default function AppLayout() {
  // location.key muda até ao clicar no item do menu da página em que já está:
  // a página recomeça do estado padrão (sai da Lixeira, fecha filtros etc.).
  const location = useLocation();
  // No celular/tablet o menu vira uma gaveta que abre pelo botão hambúrguer.
  const [menuAberto, setMenuAberto] = useState(false);

  useEffect(() => setMenuAberto(false), [location.key]);
  useEffect(() => {
    if (!menuAberto) return;
    const fechar = (e) => e.key === "Escape" && setMenuAberto(false);
    window.addEventListener("keydown", fechar);
    return () => window.removeEventListener("keydown", fechar);
  }, [menuAberto]);

  return (
    <div className="app-shell">
      <header className="mobile-bar">
        <button type="button" className="hamburguer" aria-label="Abrir menu" aria-expanded={menuAberto} onClick={() => setMenuAberto(true)}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <line x1="3" y1="6" x2="21" y2="6" /><line x1="3" y1="12" x2="21" y2="12" /><line x1="3" y1="18" x2="21" y2="18" />
          </svg>
        </button>
        <Link to="/" className="mobile-bar-marca" aria-label="Lumen Studio: ir para o início">
          <img
            src="/assets/logo.png"
            alt="Logo da Lumen Studio"
            onError={(e) => { e.currentTarget.remove(); }}
          />
          <strong>Lumen Studio</strong>
        </Link>
      </header>
      {menuAberto && <div className="menu-overlay" onClick={() => setMenuAberto(false)} aria-hidden="true" />}
      <Sidebar aberto={menuAberto} onFechar={() => setMenuAberto(false)} />
      <main className="app-main">
        <Outlet key={location.key} />
      </main>
    </div>
  );
}
