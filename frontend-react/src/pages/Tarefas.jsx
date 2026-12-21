import { useCallback, useEffect, useMemo, useState } from "react";
import { api, buscarTodos, buscarClientes } from "../api/client";
import AguardandoBackend, { rotaAindaNaoExiste } from "../components/AguardandoBackend";
import { nomeUsuario, useUsuarios } from "../components/CampoResponsavel";
import { IconeLapis } from "../components/Icones";
import ModalTarefa from "../components/ModalTarefa";
import { EVENTO_NOTIFICACOES } from "../components/useNaoLidas";
import { useAuth } from "../context/AuthContext";
import "./ClienteDetalhe.css";
import "./Notificacoes.css";

/*
  Tarefas: GET /api/tarefas/ (Admin vê todas; funcionário só as suas),
  POST/PATCH/DELETE só Admin, POST /api/tarefas/{id}/concluir/ e /reabrir/.
  Campos: { id, titulo, descricao, responsavel, criado_por, cliente, prazo,
  concluida, concluida_em, criada_em }.

  Antes ficava numa aba dentro de Notificações; agora tem tela própria.
  Reaproveita os estilos .tarefa-* de Notificacoes.css.
*/

function haQuanto(iso) {
  if (!iso) return "";
  const minutos = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (minutos < 1) return "agora";
  if (minutos < 60) return `há ${minutos} min`;
  if (minutos < 60 * 24) return `há ${Math.round(minutos / 60)} h`;
  if (minutos < 60 * 24 * 7) return `há ${Math.round(minutos / 1440)} dia(s)`;
  return new Date(iso).toLocaleDateString("pt-BR");
}

const dataBR = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString("pt-BR");
const hojeISO = () => new Date().toISOString().slice(0, 10);

export default function Tarefas() {
  const { user } = useAuth();
  const isAdmin = user?.papel === "admin";
  const usuarios = useUsuarios();
  const [tarefas, setTarefas] = useState([]);
  const [clientesMap, setClientesMap] = useState({});
  const [semTarefas, setSemTarefas] = useState(false);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [soMinhas, setSoMinhas] = useState(false);
  const [modalTarefa, setModalTarefa] = useState(undefined); // undefined fechado · null nova · objeto editar
  const [confirmarApagar, setConfirmarApagar] = useState(null);

  const carregar = useCallback(async () => {
    try {
      setTarefas(await buscarTodos("/tarefas/"));
      setSemTarefas(false);
      setErro("");
    } catch (e) {
      if (rotaAindaNaoExiste(e)) setSemTarefas(true);
      else setErro("Não foi possível carregar as tarefas.");
    }
    setCarregando(false);
  }, []);

  // Mantém a lista em dia com tarefas novas (mesmo ritmo das notificações).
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
    buscarClientes()
      .then((cs) => setClientesMap(Object.fromEntries(cs.map((c) => [c.id, c.nome]))))
      .catch(() => {});
  }, [carregar]);

  async function concluir(t) {
    try {
      const { data } = await api.post(`/tarefas/${t.id}/concluir/`);
      setTarefas((ts) => ts.map((x) => (x.id === t.id ? { ...x, concluida: true, concluida_em: new Date().toISOString(), ...data } : x)));
    } catch {
      setErro("Não foi possível concluir a tarefa.");
    }
  }

  async function reabrir(t) {
    try {
      const { data } = await api.post(`/tarefas/${t.id}/reabrir/`);
      setTarefas((ts) => ts.map((x) => (x.id === t.id ? { ...x, concluida: false, concluida_em: null, ...data } : x)));
    } catch (e) {
      setErro(rotaAindaNaoExiste(e) ? "Reabrir tarefa ainda está sendo preparado no servidor." : "Não foi possível reabrir a tarefa.");
    }
  }

  async function apagarTarefa(t) {
    try {
      await api.delete(`/tarefas/${t.id}/`);
      setTarefas((ts) => ts.filter((x) => x.id !== t.id));
      setConfirmarApagar(null);
    } catch {
      setErro("Não foi possível apagar a tarefa.");
    }
  }

  const tarefasVisiveis = useMemo(() => {
    const lista = isAdmin && soMinhas ? tarefas.filter((t) => t.responsavel === user?.id) : tarefas;
    const ordem = (t) => t.prazo || "9999-12-31";
    return {
      pendentes: lista.filter((t) => !t.concluida).sort((a, b) => ordem(a).localeCompare(ordem(b))),
      concluidas: lista.filter((t) => t.concluida).sort((a, b) => (b.concluida_em || "").localeCompare(a.concluida_em || "")),
    };
  }, [tarefas, isAdmin, soMinhas, user?.id]);

  function renderTarefa(t) {
    const atrasada = !t.concluida && t.prazo && t.prazo < hojeISO();
    const podeConcluir = isAdmin || t.responsavel === user?.id;
    return (
      <div key={t.id} className={`tarefa-item${t.concluida ? " concluida" : ""}`}>
        <button
          type="button"
          className={`tarefa-check${t.concluida ? " feita" : ""}`}
          onClick={() => (t.concluida ? podeConcluir && reabrir(t) : podeConcluir && concluir(t))}
          disabled={!podeConcluir}
          aria-label={t.concluida ? "Desmarcar tarefa" : "Marcar como feita"}
          title={t.concluida ? "Desmarcar (voltar para a fazer)" : "Marcar como feita"}
        >
          {t.concluida && <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>}
        </button>
        <div className="tarefa-corpo">
          <div className="tarefa-titulo">{t.titulo}</div>
          {t.descricao && <div className="tarefa-desc">{t.descricao}</div>}
          <div className="tarefa-meta">
            {isAdmin && <span>Para: <b>{nomeUsuario(usuarios.find((u) => u.id === t.responsavel)) || "—"}</b></span>}
            {t.cliente && <span>Cliente: {clientesMap[t.cliente] || `#${t.cliente}`}</span>}
            {t.prazo && <span className={atrasada ? "tarefa-atrasada" : ""}>{atrasada ? "⚠ Atrasada · " : "Prazo: "}{dataBR(t.prazo)}</span>}
            {t.concluida && t.concluida_em && <span>Feita {haQuanto(t.concluida_em)}</span>}
          </div>
          {confirmarApagar === t.id && (
            <div className="info-confirmar">
              <span>Apagar esta tarefa?</span>
              <button type="button" className="btn-outline" onClick={() => setConfirmarApagar(null)}>Cancelar</button>
              <button type="button" className="btn-perigo" onClick={() => apagarTarefa(t)}>Sim, apagar</button>
            </div>
          )}
        </div>
        {isAdmin && confirmarApagar !== t.id && (
          <div className="tarefa-acoes">
            <button type="button" className="icon-btn" title="Editar" aria-label={`Editar ${t.titulo}`} onClick={() => setModalTarefa(t)}>
              <IconeLapis tamanho={13} />
            </button>
            <button type="button" className="icon-btn" title="Apagar" aria-label={`Apagar ${t.titulo}`} onClick={() => setConfirmarApagar(t.id)}>✕</button>
          </div>
        )}
      </div>
    );
  }

  return (
    <>
      <div className="topbar">
        <div>
          <h2>{isAdmin ? "Tarefas" : "Minhas tarefas"}</h2>
          <p>{isAdmin ? "Passe tarefas para a equipe e acompanhe o que está pendente." : "As tarefas que foram passadas para você."}</p>
        </div>
        {isAdmin && !semTarefas && (
          <button className="btn-primary" onClick={() => setModalTarefa(null)}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></svg>
            Nova tarefa
          </button>
        )}
      </div>

      {erro && <div className="error-banner">{erro}</div>}

      {semTarefas ? (
        <AguardandoBackend tarefa="R8">
          {isAdmin
            ? "Aqui o Admin vai criar tarefas para um funcionário (escolhendo pelo nome), com prazo e cliente; a pessoa recebe a notificação e marca como feita."
            : "Aqui vão aparecer as tarefas que o Admin passar para você."}
        </AguardandoBackend>
      ) : carregando ? (
        <p className="empty-state">Carregando...</p>
      ) : (
        <>
          {isAdmin && (
            <label className="tarefa-filtro">
              <input type="checkbox" checked={soMinhas} onChange={(e) => setSoMinhas(e.target.checked)} /> Mostrar só as minhas
            </label>
          )}
          {tarefasVisiveis.pendentes.length === 0 && tarefasVisiveis.concluidas.length === 0 ? (
            <p className="empty-state">{isAdmin ? "Nenhuma tarefa ainda. Use \"Nova tarefa\" para passar algo para alguém." : "Nenhuma tarefa para você no momento."}</p>
          ) : (
            <>
              <div className="group-label">A fazer ({tarefasVisiveis.pendentes.length})</div>
              <div className="tarefa-lista">
                {tarefasVisiveis.pendentes.length ? tarefasVisiveis.pendentes.map(renderTarefa) : <p className="empty-state">Nada pendente. 🎉</p>}
              </div>
              {tarefasVisiveis.concluidas.length > 0 && (
                <>
                  <div className="group-label">Feitas ({tarefasVisiveis.concluidas.length})</div>
                  <div className="tarefa-lista">{tarefasVisiveis.concluidas.map(renderTarefa)}</div>
                </>
              )}
            </>
          )}
        </>
      )}

      {modalTarefa !== undefined && (
        <ModalTarefa
          key={modalTarefa?.id ?? "nova"}
          tarefa={modalTarefa}
          onFechar={() => setModalTarefa(undefined)}
          onSalva={(salva) => {
            setTarefas((ts) => (ts.some((t) => t.id === salva.id) ? ts.map((t) => (t.id === salva.id ? salva : t)) : [salva, ...ts]));
            setModalTarefa(undefined);
          }}
        />
      )}
    </>
  );
}
