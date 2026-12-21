import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { api, buscarTodos } from "../api/client";
import ModalCliente from "../components/ModalCliente";
import { useAuth } from "../context/AuthContext";
import { IconeLapis } from "../components/Icones";
import "./Clientes.css";

/*
  Migrado de frontend/src/pages/clientes.html — grid de cards de cliente.
  O cadastro/edição fica em components/ModalCliente.jsx ("Novo Cliente" e
  o ✎ de cada card abrem o mesmo modal).

  Os 4 números no card (Gravado / Não foi gravado / Editado / Pronto no
  protótipo) não têm um endpoint próprio de estatísticas por cliente.
  Aqui eles são recalculados a partir de GET /api/conteudos/, usando o
  vocabulário real do campo `status` do model Conteudo (Rascunho / Em
  aprovação / Ajuste / Aprovado) em vez do vocabulário do protótipo, que
  era da tela de Captação — os dois fluxos usam nomes diferentes hoje.
*/

export default function Clientes() {
  const [clientes, setClientes] = useState([]);
  const [conteudos, setConteudos] = useState([]);
  const [busca, setBusca] = useState("");
  const [filtroStatus, setFiltroStatus] = useState("todos");
  // undefined = modal fechado · null = novo cliente · objeto = editar esse cliente
  const [clienteNoModal, setClienteNoModal] = useState(undefined);
  const { user } = useAuth();
  const isAdmin = user?.papel === "admin";
  const [verLixeira, setVerLixeira] = useState(false);
  const [lixeira, setLixeira] = useState([]);
  const [erroLixeira, setErroLixeira] = useState("");
  // Exclusão suave (R7) existe quando os clientes vêm com o campo `excluido_em`.
  const temLixeira = isAdmin && clientes.some((c) => Object.prototype.hasOwnProperty.call(c, "excluido_em"));

  useEffect(() => {
    if (!verLixeira) return;
    setErroLixeira("");
    buscarTodos("/clientes/", { excluidos: 1 })
      .then((lista) => setLixeira(lista.filter((c) => c.excluido_em)))
      .catch(() => setErroLixeira("Não foi possível carregar a Lixeira."));
  }, [verLixeira]);

  async function restaurar(cliente) {
    try {
      const { data } = await api.post(`/clientes/${cliente.id}/restaurar/`);
      setLixeira((l) => l.filter((c) => c.id !== cliente.id));
      setClientes((cs) => [...cs, { ...cliente, excluido_em: null, ...data }]);
    } catch {
      setErroLixeira("Não foi possível restaurar o cliente.");
    }
  }

  const diasRestantes = (iso) => Math.max(0, 60 - Math.floor((Date.now() - new Date(iso).getTime()) / 86400000));

  useEffect(() => {
    buscarTodos("/clientes/", {
      search: busca || undefined,
      status: filtroStatus !== "todos" ? filtroStatus : undefined,
    }).then(setClientes).catch(() => {});
  }, [busca, filtroStatus]);

  useEffect(() => {
    buscarTodos("/conteudos/").then(setConteudos).catch(() => {});
  }, []);

  const statsPorCliente = useMemo(() => {
    const map = {};
    conteudos.forEach((c) => {
      if (!map[c.cliente]) map[c.cliente] = { rascunho: 0, em_aprovacao: 0, ajuste: 0, aprovado: 0, programado: 0 };
      if (map[c.cliente][c.status] !== undefined) map[c.cliente][c.status] += 1;
    });
    return map;
  }, [conteudos]);

  function clienteSalvo(salvo, { fechar }) {
    setClientes((cs) => (cs.some((c) => c.id === salvo.id) ? cs.map((c) => (c.id === salvo.id ? salvo : c)) : [...cs, salvo]));
    if (fechar) setClienteNoModal(undefined);
  }

  return (
    <>
      <div className="topbar">
        <div>
          <h2>Clientes</h2>
          <p>Gerencie as marcas e acompanhe o progresso de entregas individuais.</p>
        </div>
        <div style={{ display: "flex", gap: 10 }}>
        {temLixeira && (
          <button className="btn-outline" onClick={() => setVerLixeira((v) => !v)}>
            {verLixeira ? "← Voltar aos clientes" : "Lixeira"}
          </button>
        )}
        <button className="btn-primary" onClick={() => setClienteNoModal(null)}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></svg>
          Novo Cliente
        </button>
        </div>
      </div>

      {verLixeira && (
        <div>
          <h3 className="section-title">Lixeira</h3>
          <p className="helper-text">Clientes excluídos ficam aqui por 60 dias e depois são apagados de vez, junto com os conteúdos e as captações deles.</p>
          {erroLixeira && <div className="error-banner">{erroLixeira}</div>}
          {lixeira.length === 0 ? (
            <p className="empty-state">A Lixeira está vazia.</p>
          ) : (
            <div className="lixeira-lista">
              {lixeira.map((c) => (
                <div className="lixeira-item" key={c.id}>
                  <div>
                    <strong>{c.nome}</strong>
                    <span>
                      Excluído em {new Date(c.excluido_em).toLocaleDateString("pt-BR")} · apagado de vez em {diasRestantes(c.excluido_em)} dia(s)
                    </span>
                  </div>
                  <button type="button" className="btn-outline" onClick={() => restaurar(c)}>Restaurar</button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {!verLixeira && (<>
      <div className="toolbar">
        <div className="search-box">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" /></svg>
          <input
            type="text"
            placeholder="Buscar por nome, @usuário, segmento..."
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />
        </div>
        <div className="filter-box">
          <label>Filtro</label>
          <select value={filtroStatus} onChange={(e) => setFiltroStatus(e.target.value)}>
            <option value="todos">Todos</option>
            <option value="ativo">Ativos</option>
            <option value="inativo">Inativos</option>
          </select>
        </div>
      </div>

      {clientes.length === 0 ? (
        <p className="empty-state">Nenhum cliente cadastrado ainda.</p>
      ) : (
        <div className="client-grid">
          {clientes.map((cliente) => {
            const stats = statsPorCliente[cliente.id] || { rascunho: 0, em_aprovacao: 0, ajuste: 0, aprovado: 0, programado: 0 };
            return (
              <Link key={cliente.id} to={`/clientes/${cliente.id}`} className="client-card">
                <div className="client-card-head">
                  {cliente.nome?.toUpperCase()}
                  <button
                    type="button"
                    className="client-card-editar"
                    aria-label={`Editar ${cliente.nome}`}
                    title="Editar cliente"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setClienteNoModal(cliente);
                    }}
                  >
                    <IconeLapis tamanho={14} />
                  </button>
                </div>
                <div className="client-card-body">
                  <div className="client-title-row">
                    <div className="client-title-left">
                      <span className="client-name">{cliente.nome}</span>
                      <span className={cliente.status === "ativo" ? "badge-ativo" : "badge-inativo"}>
                        {cliente.status === "ativo" ? "Ativo" : "Inativo"}
                      </span>
                    </div>
                    <span className="client-category">{cliente.segmento || "—"}</span>
                  </div>
                  <div className="stat-grid">
                    <div className="stat-box">Rascunho <span className="stat-value">{stats.rascunho} <i className="stat-dot" style={{ background: "var(--gray-dot)" }} /></span></div>
                    <div className="stat-box">Em aprovação <span className="stat-value">{stats.em_aprovacao} <i className="stat-dot" style={{ background: "var(--orange)" }} /></span></div>
                    <div className="stat-box">Ajuste <span className="stat-value">{stats.ajuste} <i className="stat-dot" style={{ background: "var(--blue)" }} /></span></div>
                    <div className="stat-box">Aprovado <span className="stat-value">{stats.aprovado} <i className="stat-dot" style={{ background: "var(--green)" }} /></span></div>
                    <div className="stat-box" style={{ gridColumn: "1 / -1" }}>Programado <span className="stat-value">{stats.programado} <i className="stat-dot" style={{ background: "var(--purple-soft)" }} /></span></div>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}

      </>)}

      {clienteNoModal !== undefined && (
        <ModalCliente
          key={clienteNoModal?.id ?? "novo"}
          cliente={clienteNoModal}
          onFechar={() => setClienteNoModal(undefined)}
          onSalvo={clienteSalvo}
          onExcluido={(excluidoId) => {
            setClientes((cs) => cs.filter((c) => c.id !== excluidoId));
            setClienteNoModal(undefined);
          }}
        />
      )}
    </>
  );
}
