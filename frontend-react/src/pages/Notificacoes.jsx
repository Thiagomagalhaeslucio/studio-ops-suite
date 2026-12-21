import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, buscarTodos } from "../api/client";
import AguardandoBackend, { rotaAindaNaoExiste } from "../components/AguardandoBackend";
import { EVENTO_NOTIFICACOES, avisarNotificacoesMudaram, ehAtraso, lerMostrarAtrasos, salvarMostrarAtrasos } from "../components/useNaoLidas";
import { useAuth } from "../context/AuthContext";
import "./ClienteDetalhe.css";
import "./Notificacoes.css";

/*
  Central de avisos do usuário logado. (As tarefas têm tela própria: Tarefas.jsx.)

  Notificações: GET /api/notificacoes/?lida=false|true (só as do usuário),
  POST /api/notificacoes/{id}/marcar-lida/ e /marcar-todas-lidas/.
  Campos: { id, tipo, texto, link, lida, lida_em, criada_em }. Lidas somem
  60 dias depois (o backend apaga).

  Enquanto a rota não existir (404), a tela mostra o aviso.

  Prioridade: avisos importantes (tarefa, cliente excluído, contrato,
  captação aprovada...) aparecem primeiro; avisos de ATRASO ficam agrupados
  num bloco recolhível e cada pessoa pode escondê-los (Preferências), pra
  não lotar a lista e abafar o que importa.
*/

const TIPOS = {
  tarefa: { cor: "purple", rotulo: "Tarefa" },
  captacao_aprovada: { cor: "green", rotulo: "Captação aprovada" },
  conteudo_atrasado: { cor: "red", rotulo: "Atrasado" },
  cliente_excluido: { cor: "red", rotulo: "Cliente excluído" },
  contrato: { cor: "orange", rotulo: "Contrato" },
  aviso: { cor: "gray", rotulo: "Aviso" },
};

function iconePorCor(cor) {
  const paths = {
    red: <><circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" /></>,
    orange: <path d="M12 22c5.5-1 9-5.5 9-11V5l-9-3-9 3v6c0 5.5 3.5 10 9 11z" />,
    purple: <><path d="M9 11l3 3L22 4" /><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" /></>,
    gray: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.73 21a2 2 0 0 1-3.46 0" /></>,
    green: <path d="M20 6L9 17l-5-5" />,
  };
  return paths[cor] || paths.gray;
}

function haQuanto(iso) {
  if (!iso) return "";
  const minutos = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (minutos < 1) return "agora";
  if (minutos < 60) return `há ${minutos} min`;
  if (minutos < 60 * 24) return `há ${Math.round(minutos / 60)} h`;
  if (minutos < 60 * 24 * 7) return `há ${Math.round(minutos / 1440)} dia(s)`;
  return new Date(iso).toLocaleDateString("pt-BR");
}

export default function Notificacoes() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [aba, setAba] = useState("nao_lidas");
  const [notificacoes, setNotificacoes] = useState({ nao_lidas: [], lidas: [] });
  const [semNotificacoes, setSemNotificacoes] = useState(false);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [mostrarAtrasos, setMostrarAtrasos] = useState(() => lerMostrarAtrasos(user?.id));
  const [atrasosAbertos, setAtrasosAbertos] = useState(false);

  function mudarPreferenciaAtrasos(valor) {
    setMostrarAtrasos(valor);
    salvarMostrarAtrasos(user?.id, valor);
  }

  const carregar = useCallback(async () => {
    setErro("");
    const [naoLidas, lidas] = await Promise.allSettled([
      buscarTodos("/notificacoes/", { lida: false }),
      buscarTodos("/notificacoes/", { lida: true }),
    ]);
    if (naoLidas.status === "fulfilled" && lidas.status === "fulfilled") {
      setNotificacoes({ nao_lidas: naoLidas.value, lidas: lidas.value });
      setSemNotificacoes(false);
    } else if (rotaAindaNaoExiste(naoLidas.reason)) {
      setSemNotificacoes(true);
    } else {
      setErro("Não foi possível carregar as notificações.");
    }
    setCarregando(false);
  }, []);

  // Mantém a tela em dia com avisos novos (mesmo ritmo do contador do menu).
  useEffect(() => {
    const timer = setInterval(carregar, 60000);
    window.addEventListener(EVENTO_NOTIFICACOES, carregar);
    return () => {
      clearInterval(timer);
      window.removeEventListener(EVENTO_NOTIFICACOES, carregar);
    };
  }, [carregar]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  async function abrirNotificacao(n) {
    if (!n.lida) {
      try {
        await api.post(`/notificacoes/${n.id}/marcar-lida/`);
        setNotificacoes((atual) => ({
          nao_lidas: atual.nao_lidas.filter((x) => x.id !== n.id),
          lidas: [{ ...n, lida: true, lida_em: new Date().toISOString() }, ...atual.lidas],
        }));
        avisarNotificacoesMudaram();
      } catch {
        setErro("Não foi possível marcar como lida.");
      }
    }
    // Avisos de tarefa antigos apontam para /notificacoes; as tarefas agora têm tela própria.
    if (n.tipo === "tarefa" && (!n.link || n.link === "/notificacoes")) navigate("/tarefas");
    else if (n.link?.startsWith("/")) navigate(n.link);
  }

  async function marcarTodas() {
    try {
      await api.post("/notificacoes/marcar-todas-lidas/");
      const agora = new Date().toISOString();
      setNotificacoes((atual) => ({ nao_lidas: [], lidas: [...atual.nao_lidas.map((n) => ({ ...n, lida: true, lida_em: agora })), ...atual.lidas] }));
      avisarNotificacoesMudaram();
    } catch {
      setErro("Não foi possível marcar todas como lidas.");
    }
  }

  const abas = [
    { id: "nao_lidas", label: "Não lidas", count: notificacoes.nao_lidas.filter((n) => mostrarAtrasos || !ehAtraso(n)).length },
    { id: "lidas", label: "Lidas", count: notificacoes.lidas.length },
  ];

  function renderNotificacoes(lista) {
    if (semNotificacoes) {
      return (
        <AguardandoBackend tarefa="R8">
          Aqui vão aparecer os avisos de cada pessoa: tarefas novas, captações aprovadas, conteúdos atrasados e, para o
          Admin, clientes excluídos e mudanças em contrato.
        </AguardandoBackend>
      );
    }
    if (carregando) return <p className="empty-state">Carregando...</p>;
    if (lista.length === 0) {
      return <p className="empty-state">{aba === "nao_lidas" ? "Tudo em dia — nenhuma notificação nova." : "Nenhuma notificação lida."}</p>;
    }
    const importantes = lista.filter((n) => !ehAtraso(n));
    const atrasos = lista.filter(ehAtraso);
    const atrasosVisiveis = mostrarAtrasos || aba === "lidas";
    return (
      <>
        {importantes.length > 0 ? (
          <div className="notif-list">{importantes.map(renderItem)}</div>
        ) : (
          aba === "nao_lidas" && <p className="empty-state notif-vazio">Nenhum aviso importante novo.</p>
        )}
        {atrasos.length > 0 && atrasosVisiveis && (
          <div className="notif-grupo-atrasos">
            <button type="button" className="notif-grupo-cabeca" onClick={() => setAtrasosAbertos((a) => !a)} aria-expanded={atrasosAbertos}>
              <span className="notif-icon red" aria-hidden="true">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{iconePorCor("red")}</svg>
              </span>
              <span className="notif-grupo-texto">
                <strong>⚠ {atrasos.length} {atrasos.length === 1 ? "aviso de conteúdo atrasado" : "avisos de conteúdos atrasados"}</strong>
                <span>Agrupados pra não lotar a lista · {atrasosAbertos ? "clique para fechar" : "clique para ver"}</span>
              </span>
              <span className="notif-grupo-seta">{atrasosAbertos ? "▴" : "▾"}</span>
            </button>
            {atrasosAbertos && (
              <div className="notif-list notif-grupo-lista">
                {atrasos.map(renderItem)}
                {aba === "nao_lidas" && (
                  <button type="button" className="link-btn" onClick={marcarAtrasosComoLidos}>Marcar estes atrasos como lidos</button>
                )}
              </div>
            )}
          </div>
        )}
        {atrasos.length > 0 && !atrasosVisiveis && (
          <p className="notif-nota">
            {atrasos.length} aviso(s) de atraso escondido(s) pelas suas preferências.{" "}
            <button type="button" className="link-btn" onClick={() => mudarPreferenciaAtrasos(true)}>Mostrar</button>
          </p>
        )}
      </>
    );
  }

  function renderItem(n) {
    const tipo = TIPOS[n.tipo] || TIPOS.aviso;
    return (
      <button type="button" key={n.id} className={`notif-item${n.lida ? "" : " unread"}`} onClick={() => abrirNotificacao(n)}>
        <div className={`notif-icon ${tipo.cor}`}>
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            {iconePorCor(tipo.cor)}
          </svg>
        </div>
        <div className="notif-body">
          <div className="notif-top-row">
            <div className="notif-title">{n.texto}</div>
            <div className="notif-time">{haQuanto(n.criada_em)}</div>
          </div>
          <div className="notif-desc">
            {tipo.rotulo}
            {n.link && " · clique para abrir"}
          </div>
        </div>
      </button>
    );
  }

  async function marcarAtrasosComoLidos() {
    const atrasos = notificacoes.nao_lidas.filter(ehAtraso);
    try {
      await Promise.all(atrasos.map((n) => api.post(`/notificacoes/${n.id}/marcar-lida/`)));
      const agora = new Date().toISOString();
      setNotificacoes((atual) => ({
        nao_lidas: atual.nao_lidas.filter((n) => !ehAtraso(n)),
        lidas: [...atrasos.map((n) => ({ ...n, lida: true, lida_em: agora })), ...atual.lidas],
      }));
      avisarNotificacoesMudaram();
    } catch {
      setErro("Não foi possível marcar os atrasos como lidos.");
    }
  }

  return (
    <>
      <div className="topbar">
        <div>
          <h2>Notificações</h2>
          <p>Seus avisos do sistema.</p>
        </div>
        <div style={{ display: "flex", gap: 10 }}>
          {!semNotificacoes && notificacoes.nao_lidas.length > 0 && (
            <button className="btn-outline" onClick={marcarTodas}>Marcar todas como lidas</button>
          )}
        </div>
      </div>

      {erro && <div className="error-banner">{erro}</div>}

      <div className="notif-barra">
      <div className="filter-tabs" role="tablist">
        {abas.map((a) => (
          <button type="button" role="tab" aria-selected={aba === a.id} key={a.id} className={`filter-tab${aba === a.id ? " active" : ""}`} onClick={() => setAba(a.id)}>
            {a.label} <span className="count">{a.count}</span>
          </button>
        ))}
      </div>
      {!semNotificacoes && (
        <label className="notif-preferencia" title="Preferência guardada neste navegador">
          <input type="checkbox" checked={mostrarAtrasos} onChange={(e) => mudarPreferenciaAtrasos(e.target.checked)} />
          Mostrar avisos de atraso
        </label>
      )}
      </div>

      {aba === "nao_lidas" && renderNotificacoes(notificacoes.nao_lidas)}
      {aba === "lidas" && (
        <>
          {!semNotificacoes && <p className="notif-nota">As notificações lidas ficam aqui por 60 dias e depois somem.</p>}
          {renderNotificacoes(notificacoes.lidas)}
        </>
      )}
    </>
  );
}
