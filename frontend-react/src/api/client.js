import axios from "axios";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000/api";

export const api = axios.create({ baseURL: API_URL });

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("access_token");
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// A API pagina as listagens (20 por página). Esta função segue o campo `next`
// até a última página e devolve todos os itens num array só. Pede 200 por página
// (o máximo do servidor) para fazer poucas requisições.
export async function buscarTodos(url, params) {
  const itens = [];
  let { data } = await api.get(url, { params: { page_size: 200, ...params } });
  while (true) {
    if (!data.results) return [...itens, ...data]; // endpoint sem paginação
    itens.push(...data.results);
    if (!data.next) return itens;
    ({ data } = await api.get(data.next));
  }
}

// Lista completa de clientes (sem filtros), guardada por 30 s e descartada quando alguém cria/edita/apaga
// um cliente. Várias telas pedem a mesma lista ao abrir; assim ela vem do servidor só uma vez.
let cacheClientes = null;
let cacheClientesEm = 0;
export function buscarClientes() {
  if (!cacheClientes || Date.now() - cacheClientesEm > 30000) {
    cacheClientesEm = Date.now();
    cacheClientes = buscarTodos("/clientes/").catch((e) => {
      cacheClientes = null;
      throw e;
    });
  }
  return cacheClientes;
}
export const limparCacheClientes = () => {
  cacheClientes = null;
};
api.interceptors.response.use((response) => {
  const metodo = (response.config.method || "get").toLowerCase();
  if (metodo !== "get" && (response.config.url || "").includes("/clientes")) limparCacheClientes();
  return response;
});

// Se o access token expirar, tenta renovar uma vez usando o refresh token
// antes de forçar logout.
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error.config;
    if (error.response?.status === 401 && !original._retry) {
      original._retry = true;
      const refresh = localStorage.getItem("refresh_token");
      if (refresh) {
        try {
          const { data } = await axios.post(`${API_URL}/auth/refresh/`, { refresh });
          localStorage.setItem("access_token", data.access);
          // O servidor troca o refresh a cada uso (o antigo é bloqueado): guarda o novo.
          if (data.refresh) localStorage.setItem("refresh_token", data.refresh);
          original.headers.Authorization = `Bearer ${data.access}`;
          return api(original);
        } catch {
          localStorage.removeItem("access_token");
          localStorage.removeItem("refresh_token");
        }
      }
    }
    return Promise.reject(error);
  }
);
