import { Link, NavLink } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import useNaoLidas from "./useNaoLidas";
import useInstalarApp from "./useInstalarApp";

/*
  Sidebar única, usada por AppLayout em todas as páginas internas.
  Antes cada .html (dashboard, clientes, conteudos...) tinha essa marcação
  copiada e colada; qualquer mudança exigia editar 7 arquivos. Agora é um
  componente só.

  "Notificações" (avisos do sistema) e "Tarefas" (o que o Admin passa para a
  equipe) são itens separados, um embaixo do outro.
*/
const NAV_ITEMS = [
  {
    to: "/",
    label: "Início",
    end: true,
    icon: (
      <>
        <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
        <path d="M9 22V12h6v10" />
      </>
    ),
  },
  {
    to: "/clientes",
    label: "Clientes",
    icon: (
      <>
        <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
        <path d="M16 3.13a4 4 0 0 1 0 7.75" />
      </>
    ),
  },
  {
    to: "/conteudos",
    label: "Conteúdos",
    end: true, // senão "Conteúdos" também fica marcado dentro da Fila de Edições
    icon: (
      <>
        <rect x="3" y="3" width="7" height="7" rx="1.5" />
        <rect x="14" y="3" width="7" height="7" rx="1.5" />
        <rect x="3" y="14" width="7" height="7" rx="1.5" />
        <rect x="14" y="14" width="7" height="7" rx="1.5" />
      </>
    ),
  },
  {
    to: "/conteudos/fila-edicao",
    label: "Fila de Edições",
    icon: (
      <>
        <circle cx="6" cy="6" r="3" />
        <circle cx="6" cy="18" r="3" />
        <line x1="20" y1="4" x2="8.12" y2="15.88" />
        <line x1="14.47" y1="14.48" x2="20" y2="20" />
        <line x1="8.12" y1="8.12" x2="12" y2="12" />
      </>
    ),
  },
  {
    to: "/captacoes",
    label: "Captações",
    icon: (
      <>
        <path d="M23 7l-7 5 7 5V7z" />
        <rect x="1" y="5" width="15" height="14" rx="2" ry="2" />
      </>
    ),
  },
  {
    to: "/desempenho",
    label: "Desempenho",
    icon: (
      <>
        <line x1="18" y1="20" x2="18" y2="10" />
        <line x1="12" y1="20" x2="12" y2="4" />
        <line x1="6" y1="20" x2="6" y2="14" />
      </>
    ),
  },
  {
    to: "/notificacoes",
    label: "Notificações",
    icon: (
      <>
        <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
        <path d="M13.73 21a2 2 0 0 1-3.46 0" />
      </>
    ),
  },
  {
    to: "/tarefas",
    label: "Tarefas",
    icon: (
      <>
        <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
        <rect x="8" y="2" width="8" height="4" rx="1" ry="1" />
        <path d="M9 14l2 2 4-4" />
      </>
    ),
  },
  {
    to: "/equipe",
    label: "Equipe",
    soAdmin: true,
    icon: (
      <>
        <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <line x1="19" y1="8" x2="19" y2="14" />
        <line x1="22" y1="11" x2="16" y2="11" />
      </>
    ),
  },
  {
    to: "/auditoria",
    label: "Auditoria",
    soAdmin: true,
    icon: (
      <>
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
        <path d="M9 12l2 2 4-4" />
      </>
    ),
  },
];

export default function Sidebar({ aberto = false, onFechar }) {
  const { user, logout } = useAuth();
  const avisos = useNaoLidas(user?.id);
  const { podeInstalar, instalar } = useInstalarApp();

  const iniciais = user?.first_name
    ? `${user.first_name[0]}${user.last_name?.[0] ?? ""}`.toUpperCase()
    : "LS";

  return (
    <aside className={`sidebar${aberto ? " aberto" : ""}`}>
      <div className="brand">
        <Link to="/" className="brand-link" aria-label="Lumen Studio: ir para o início" onClick={onFechar}>
          <div className="logo">
            <img
              src="/assets/logo.png"
              alt="Logo da agência"
              onError={(e) => {
                e.currentTarget.remove();
              }}
            />
          </div>
          <div className="brand-text">
            <h1>Lumen Studio</h1>
          </div>
        </Link>
        {onFechar && (
          <button type="button" className="menu-fechar" aria-label="Fechar menu" onClick={onFechar}>✕</button>
        )}
      </div>

      <nav>
        {NAV_ITEMS.filter((item) => !item.soAdmin || user?.papel === "admin").map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) => `nav-item${isActive ? " active" : ""}`}
          >
            <svg
              className={item.to === "/notificacoes" && avisos.chegouNova ? "sino-tocando" : undefined}
              width="17"
              height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              {item.icon}
            </svg>
            {item.label}
            {item.to === "/notificacoes" && avisos.importantes > 0 && (
              <span className={`nav-contador${avisos.chegouNova ? " pulando" : ""}`} aria-label={`${avisos.importantes} avisos não lidos`}>
                {avisos.importantes > 99 ? "99+" : avisos.importantes}
              </span>
            )}
            {item.to === "/notificacoes" && avisos.importantes === 0 && avisos.atrasos > 0 && avisos.mostrarAtrasos && (
              <span className="nav-bolinha" aria-label="Há avisos de atraso" title="Avisos de atraso não lidos" />
            )}
          </NavLink>
        ))}
        {podeInstalar && (
          <button type="button" className="nav-item" onClick={instalar} style={{ width: "100%", background: "none", border: 0, cursor: "pointer", font: "inherit", textAlign: "left" }}>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="7 10 12 15 17 10" />
              <line x1="12" y1="15" x2="12" y2="3" />
            </svg>
            Instalar aplicativo
          </button>
        )}
      </nav>

      <div className="sidebar-footer">
        <NavLink to="/minha-conta" className="avatar-circle" aria-label="Minha conta" title="Minha conta" onClick={onFechar} style={{ color: "inherit", textDecoration: "none" }}>{iniciais}</NavLink>
        <NavLink to="/minha-conta" className="user-info" onClick={onFechar} style={{ color: "inherit", textDecoration: "none" }}>
          <div className="name">{user?.first_name || "Usuário"} {user?.last_name || ""}</div>
          <div className="role">{user?.papel === "admin" ? "Administrador" : "Funcionário"}</div>
        </NavLink>
        <button className="logout-btn" aria-label="Sair" onClick={logout}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
            <polyline points="16 17 21 12 16 7" />
            <line x1="21" y1="12" x2="9" y2="12" />
          </svg>
        </button>
      </div>
    </aside>
  );
}
