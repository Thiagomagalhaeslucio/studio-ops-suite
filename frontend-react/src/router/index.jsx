import { createBrowserRouter, Outlet } from "react-router-dom";
import AppLayout from "../layouts/AppLayout";
import Dashboard from "../pages/Dashboard";
import EsqueciSenha from "../pages/EsqueciSenha";
import Login from "../pages/Login";
import RedefinirSenha from "../pages/RedefinirSenha";
import RequireAdmin from "./RequireAdmin";
import RequireAuth from "./RequireAuth";

// Cada tela é um pedaço separado do pacote: só baixa quando a pessoa abre a página (o primeiro acesso fica mais leve).
const carregar = (importar) => async () => ({ Component: (await importar()).default });

/*
  Cada tela do protótipo HTML vira uma entrada aqui. Pra adicionar uma
  página nova, basta:
    1. Criar o arquivo em src/pages/
    2. Importar e adicionar uma <Route> dentro do grupo com AppLayout
  Nenhuma outra página precisa ser tocada.
*/
export const router = createBrowserRouter([
  { path: "/login", element: <Login /> },
  { path: "/esqueci-senha", element: <EsqueciSenha /> },
  { path: "/redefinir-senha", element: <RedefinirSenha /> },
  {
    path: "/",
    element: (
      <RequireAuth>
        <AppLayout />
      </RequireAuth>
    ),
    children: [
      { index: true, element: <Dashboard /> },
      { path: "clientes", lazy: carregar(() => import("../pages/Clientes")) },
      { path: "clientes/:id", lazy: carregar(() => import("../pages/ClienteDetalhe")) },
      { path: "conteudos", lazy: carregar(() => import("../pages/Conteudos")) },
      { path: "conteudos/fila-edicao", lazy: carregar(() => import("../pages/FilaEdicao")) },
      { path: "captacoes", lazy: carregar(() => import("../pages/Captacao")) },
      { path: "desempenho", lazy: carregar(() => import("../pages/Desempenho")) },
      { path: "minha-conta", lazy: carregar(() => import("../pages/MinhaConta")) },
      { path: "notificacoes", lazy: carregar(() => import("../pages/Notificacoes")) },
      { path: "tarefas", lazy: carregar(() => import("../pages/Tarefas")) },
      { path: "equipe", element: <RequireAdmin><Outlet /></RequireAdmin>, children: [{ index: true, lazy: carregar(() => import("../pages/Equipe")) }] },
      { path: "auditoria", element: <RequireAdmin><Outlet /></RequireAdmin>, children: [{ index: true, lazy: carregar(() => import("../pages/Auditoria")) }] },
    ],
  },
]);
