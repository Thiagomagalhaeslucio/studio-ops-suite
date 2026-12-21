import { useEffect, useState } from "react";
import { api, buscarTodos } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { limparCacheUsuarios, nomeUsuario } from "../components/CampoResponsavel";
import "./Clientes.css";
import "./ClienteDetalhe.css";
import "./Equipe.css";

/*
  Equipe (só Admin): lista as contas e cadastra funcionário novo.
  POST /api/usuarios/ { first_name, last_name, email, papel }: a senha temporária é gerada pelo
  servidor e vai só por e-mail (o Admin nunca a vê). 400 = dado inválido/e-mail repetido;
  502 = o e-mail não saiu e a conta NÃO foi criada.
*/
const VAZIO = { first_name: "", last_name: "", email: "", papel: "funcionario" };

function ModalNovoFuncionario({ onFechar, onCriado }) {
  const [form, setForm] = useState(VAZIO);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const mudar = (campo, valor) => setForm((f) => ({ ...f, [campo]: valor }));

  async function salvar(e) {
    e.preventDefault();
    if (!form.first_name.trim() || !form.last_name.trim() || !form.email.trim()) {
      return setErro("Preencha nome, sobrenome e e-mail.");
    }
    setSalvando(true);
    setErro("");
    try {
      const { data } = await api.post("/usuarios/", {
        first_name: form.first_name.trim(),
        last_name: form.last_name.trim(),
        email: form.email.trim(),
        papel: form.papel,
      });
      onCriado(data);
    } catch (err) {
      const d = err?.response?.data;
      setErro(
        err?.response?.status === 502
          ? d?.detail || "Não foi possível enviar o e-mail. A conta não foi criada."
          : d?.email?.[0] || d?.first_name?.[0] || d?.last_name?.[0] || d?.detail || "Não foi possível cadastrar. Confira os dados.",
      );
      setSalvando(false);
    }
  }

  return (
    <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget && !salvando) onFechar(); }}>
      <form className="modal-box modal-box-small" onSubmit={salvar}>
        <div className="modal-header">
          <h3>Novo funcionário</h3>
          <button type="button" className="modal-close" aria-label="Fechar" onClick={onFechar}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
          </button>
        </div>
        <div className="modal-body">
          <div className="form-grid">
            <div className="form-field">
              <label>Nome*</label>
              <input type="text" value={form.first_name} onChange={(e) => mudar("first_name", e.target.value)} autoFocus />
            </div>
            <div className="form-field">
              <label>Sobrenome*</label>
              <input type="text" value={form.last_name} onChange={(e) => mudar("last_name", e.target.value)} />
            </div>
            <div className="form-field full">
              <label>E-mail*</label>
              <input type="email" value={form.email} onChange={(e) => mudar("email", e.target.value)} placeholder="nome@exemplo.com.br" />
            </div>
            <div className="form-field full">
              <label>Papel</label>
              <select value={form.papel} onChange={(e) => mudar("papel", e.target.value)}>
                <option value="funcionario">Funcionário</option>
                <option value="admin">Administrador</option>
              </select>
            </div>
          </div>
          <p className="equipe-aviso">Uma senha temporária será enviada para esse e-mail. No primeiro acesso, a pessoa escolhe a senha dela.</p>
        </div>
        {erro && <p role="alert" style={{ color: "#e5484d", fontSize: 12.5, margin: "0 24px 12px" }}>{erro}</p>}
        <div className="modal-footer">
          <button className="btn-save" type="button" onClick={onFechar} style={{ background: "transparent", color: "var(--text-secondary)", border: "1px solid var(--border)" }}>
            Cancelar
          </button>
          <button className="btn-save" type="submit" disabled={salvando}>
            {salvando ? "Enviando..." : "Cadastrar e enviar e-mail"}
          </button>
        </div>
      </form>
    </div>
  );
}

function ModalEditarUsuario({ usuario, ehVoce, onFechar, onSalvo }) {
  const [form, setForm] = useState({
    first_name: usuario.first_name || "",
    last_name: usuario.last_name || "",
    email: usuario.email,
    papel: usuario.papel,
  });
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const mudar = (campo, valor) => setForm((f) => ({ ...f, [campo]: valor }));

  async function salvar(e) {
    e.preventDefault();
    if (!form.first_name.trim() || !form.last_name.trim() || !form.email.trim()) {
      return setErro("Preencha nome, sobrenome e e-mail.");
    }
    setSalvando(true);
    setErro("");
    try {
      const dados = { first_name: form.first_name.trim(), last_name: form.last_name.trim(), email: form.email.trim() };
      if (!ehVoce) dados.papel = form.papel; // o próprio papel o servidor não deixa mudar
      const { data } = await api.patch(`/usuarios/${usuario.id}/`, dados);
      onSalvo(data);
    } catch (err) {
      const d = err?.response?.data;
      setErro(d?.email?.[0] || d?.papel?.[0] || d?.first_name?.[0] || d?.last_name?.[0] || d?.detail || "Não foi possível salvar.");
      setSalvando(false);
    }
  }

  return (
    <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget && !salvando) onFechar(); }}>
      <form className="modal-box modal-box-small" onSubmit={salvar}>
        <div className="modal-header">
          <h3>Editar conta</h3>
          <button type="button" className="modal-close" aria-label="Fechar" onClick={onFechar}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
          </button>
        </div>
        <div className="modal-body">
          <div className="form-grid">
            <div className="form-field">
              <label>Nome*</label>
              <input type="text" value={form.first_name} onChange={(e) => mudar("first_name", e.target.value)} autoFocus />
            </div>
            <div className="form-field">
              <label>Sobrenome*</label>
              <input type="text" value={form.last_name} onChange={(e) => mudar("last_name", e.target.value)} />
            </div>
            <div className="form-field full">
              <label>E-mail*</label>
              <input type="email" value={form.email} onChange={(e) => mudar("email", e.target.value)} />
            </div>
            <div className="form-field full">
              <label>Papel</label>
              <select value={form.papel} onChange={(e) => mudar("papel", e.target.value)} disabled={ehVoce}>
                <option value="funcionario">Funcionário</option>
                <option value="admin">Administrador</option>
              </select>
            </div>
          </div>
          {form.email.trim() !== usuario.email && (
            <p className="equipe-aviso">Ao trocar o e-mail, a pessoa passa a entrar com o novo endereço.</p>
          )}
        </div>
        {erro && <p role="alert" style={{ color: "#e5484d", fontSize: 12.5, margin: "0 24px 12px" }}>{erro}</p>}
        <div className="modal-footer">
          <button className="btn-save" type="button" onClick={onFechar} style={{ background: "transparent", color: "var(--text-secondary)", border: "1px solid var(--border)" }}>
            Cancelar
          </button>
          <button className="btn-save" type="submit" disabled={salvando}>{salvando ? "Salvando..." : "Salvar"}</button>
        </div>
      </form>
    </div>
  );
}

function ModalConfirmarDesativar({ usuario, onFechar, onConfirmar, salvando }) {
  return (
    <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget && !salvando) onFechar(); }}>
      <div className="modal-box modal-box-small" role="dialog" aria-modal="true">
        <div className="modal-header"><h3>Desativar conta?</h3></div>
        <div className="modal-body">
          <p style={{ fontSize: 13.5, margin: 0, color: "var(--text-secondary)" }}>
            <strong>{nomeUsuario(usuario)}</strong> perde o acesso na hora. Conteúdos, tarefas e o histórico dela continuam
            no sistema, e você pode restaurar a conta quando quiser.
          </p>
        </div>
        <div className="modal-footer">
          <button className="btn-save" type="button" onClick={onFechar} style={{ background: "transparent", color: "var(--text-secondary)", border: "1px solid var(--border)" }}>
            Cancelar
          </button>
          <button className="btn-perigo" type="button" onClick={onConfirmar} disabled={salvando}>
            {salvando ? "Desativando..." : "Desativar"}
          </button>
        </div>
      </div>
    </div>
  );
}

// "visto há 3 min", "visto há 2 h", "visto há 4 dias"
function vistoHa(iso) {
  if (!iso) return "Nunca entrou";
  const min = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (min < 60) return `Visto há ${min} min`;
  if (min < 60 * 24) return `Visto há ${Math.round(min / 60)} h`;
  const dias = Math.round(min / 60 / 24);
  return `Visto há ${dias} ${dias === 1 ? "dia" : "dias"}`;
}

export default function Equipe() {
  const { user } = useAuth();
  const [usuarios, setUsuarios] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [mensagem, setMensagem] = useState("");
  const [abrindo, setAbrindo] = useState(false);
  const [editando, setEditando] = useState(null);
  const [desativando, setDesativando] = useState(null);
  const [trabalhando, setTrabalhando] = useState(false);

  function carregar() {
    return buscarTodos("/usuarios/")
      .then(setUsuarios)
      .catch(() => setErro("Não foi possível carregar a equipe."))
      .finally(() => setCarregando(false));
  }

  useEffect(() => {
    carregar();
    // atualiza sozinha para a bolinha de "online" não ficar velha
    const timer = setInterval(carregar, 60000);
    return () => clearInterval(timer);
  }, []);

  function aviso(texto) {
    setErro("");
    setMensagem(texto);
  }

  function criado(u) {
    limparCacheUsuarios(); // os seletores de responsável passam a incluir a pessoa nova
    setAbrindo(false);
    carregar().then(() => aviso(`${nomeUsuario(u)} foi cadastrado(a). A senha temporária foi enviada para ${u.email}.`));
  }

  function salvo(u) {
    limparCacheUsuarios();
    setEditando(null);
    carregar().then(() => aviso(`Conta de ${nomeUsuario(u)} atualizada.`));
  }

  // Desbloquear, restaurar e desativar: uma chamada, uma mensagem, recarrega a lista.
  async function acao(chamada, texto, depois) {
    setTrabalhando(true);
    setMensagem("");
    try {
      await chamada();
      limparCacheUsuarios();
      depois?.();
      await carregar();
      aviso(texto);
    } catch (err) {
      setErro(err?.response?.data?.detail || "Não foi possível concluir a ação.");
    } finally {
      setTrabalhando(false);
    }
  }

  const ativos = usuarios.filter((u) => u.is_active !== false);
  const desativados = usuarios.filter((u) => u.is_active === false);

  return (
    <>
      <div className="topbar">
        <div>
          <h2>Equipe</h2>
          <p>Quem tem acesso ao sistema. A senha temporária de cada pessoa nova vai só por e-mail.</p>
        </div>
        <button type="button" className="btn-primary" onClick={() => { setMensagem(""); setAbrindo(true); }}>
          + Novo funcionário
        </button>
      </div>

      {erro && <div className="error-banner">{erro}</div>}
      {mensagem && <div className="ok-banner">{mensagem}</div>}

      {carregando ? (
        <p className="empty-state">Carregando...</p>
      ) : (
        <>
          <div className="equipe-lista">
            {ativos.map((u) => (
              <div className="equipe-item" key={u.id}>
                <span
                  className={`equipe-status${u.online ? " online" : ""}`}
                  title={u.online ? "Online agora" : vistoHa(u.ultimo_acesso)}
                  aria-label={u.online ? "Online" : "Offline"}
                />
                <div className="equipe-nome">
                  <strong>{nomeUsuario(u)}{u.id === user?.id ? " (você)" : ""}</strong>
                  <span>{u.email}</span>
                  <span className="equipe-visto">{u.online ? "Online agora" : vistoHa(u.ultimo_acesso)}</span>
                </div>
                <span className="equipe-papel">{u.papel === "admin" ? "Administrador" : "Funcionário"}</span>
                {u.deve_trocar_senha && <span className="equipe-pendente">Ainda não trocou a senha</span>}
                {u.bloqueado && <span className="equipe-bloqueado">Bloqueado por senha errada</span>}
                <div className="equipe-acoes">
                  {u.bloqueado && (
                    <button type="button" className="btn-outline" disabled={trabalhando}
                      onClick={() => acao(() => api.post(`/usuarios/${u.id}/desbloquear/`), `Conta de ${nomeUsuario(u)} desbloqueada.`)}>
                      Desbloquear
                    </button>
                  )}
                  <button type="button" className="btn-outline" onClick={() => setEditando(u)}>Editar</button>
                  {u.id !== user?.id && (
                    <button type="button" className="btn-outline" onClick={() => setDesativando(u)}>Desativar</button>
                  )}
                </div>
              </div>
            ))}
          </div>

          {desativados.length > 0 && (
            <>
              <h3 className="section-title" style={{ marginTop: 28 }}>Desativados</h3>
              <div className="equipe-lista">
                {desativados.map((u) => (
                  <div className="equipe-item desativado" key={u.id}>
                    <div className="equipe-nome">
                      <strong>{nomeUsuario(u)}</strong>
                      <span>{u.email}</span>
                    </div>
                    <span className="equipe-papel">{u.papel === "admin" ? "Administrador" : "Funcionário"}</span>
                    <div className="equipe-acoes">
                      <button type="button" className="btn-outline" disabled={trabalhando}
                        onClick={() => acao(() => api.post(`/usuarios/${u.id}/restaurar/`), `Conta de ${nomeUsuario(u)} restaurada.`)}>
                        Restaurar
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </>
      )}

      {abrindo && <ModalNovoFuncionario onFechar={() => setAbrindo(false)} onCriado={criado} />}
      {editando && <ModalEditarUsuario usuario={editando} ehVoce={editando.id === user?.id} onFechar={() => setEditando(null)} onSalvo={salvo} />}
      {desativando && (
        <ModalConfirmarDesativar
          usuario={desativando}
          salvando={trabalhando}
          onFechar={() => setDesativando(null)}
          onConfirmar={() =>
            acao(() => api.delete(`/usuarios/${desativando.id}/`), `Conta de ${nomeUsuario(desativando)} desativada.`, () => setDesativando(null))
          }
        />
      )}
    </>
  );
}
