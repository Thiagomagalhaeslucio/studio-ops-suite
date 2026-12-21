import { useEffect, useRef, useState } from "react";

/*
  Campos de data e hora sempre no padrão brasileiro.

  O <input type="date"> / <input type="time"> nativo segue o idioma do
  navegador/sistema (no Chrome em inglês aparece MM/DD/YYYY e AM/PM) e não
  dá pra forçar por código. Por isso aqui o campo visível é texto com
  máscara (DD/MM/AAAA e HH:MM 24h).

  O `value` / `onChange` usam o formato da API ("AAAA-MM-DD" / "HH:MM"),
  "" quando o campo está vazio. Se o usuário deixar o campo incompleto ou
  inválido (ex.: "14:3", "31/02/2026"), o onChange recebe o texto digitado
  como está — use dataCompleta()/horaCompleta() antes de salvar pra
  bloquear o envio e avisar.
*/

const MSG_ERRO = { color: "#e5484d", fontSize: 12, marginTop: 4, display: "block" };

// true se vazio ou no formato da API; false se incompleto/inválido.
export function dataCompleta(valor) {
  return !valor || /^\d{4}-\d{2}-\d{2}$/.test(valor);
}

export function horaCompleta(valor) {
  return horaValida((valor || "").slice(0, 5)); // a API devolve "HH:MM:SS"
}

function mascararData(texto) {
  const d = texto.replace(/\D/g, "").slice(0, 8);
  if (d.length <= 2) return d;
  if (d.length <= 4) return `${d.slice(0, 2)}/${d.slice(2)}`;
  return `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}`;
}

function isoParaData(iso) {
  if (!iso) return "";
  if (!/^\d{4}-\d{2}-\d{2}/.test(iso)) return iso; // texto incompleto vindo do próprio campo
  const [ano, mes, dia] = iso.slice(0, 10).split("-");
  return `${dia}/${mes}/${ano}`;
}

// "DD/MM/AAAA" -> "AAAA-MM-DD"; "" se incompleta ou inválida (ex.: 31/02).
function dataParaIso(texto) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(texto);
  if (!m) return "";
  const [, dia, mes, ano] = m;
  const d = new Date(Number(ano), Number(mes) - 1, Number(dia));
  if (d.getFullYear() !== Number(ano) || d.getMonth() !== Number(mes) - 1 || d.getDate() !== Number(dia)) return "";
  return `${ano}-${mes}-${dia}`;
}

// Valor que o campo de data entrega pro pai a partir do texto digitado.
function valorDaData(texto) {
  return dataParaIso(texto) || texto;
}

function mascararHora(texto) {
  const d = texto.replace(/\D/g, "").slice(0, 4);
  if (d.length <= 2) return d;
  return `${d.slice(0, 2)}:${d.slice(2)}`;
}

// "HH:MM" válida (00:00 a 23:59) ou vazia.
function horaValida(texto) {
  const m = /^(\d{2}):(\d{2})$/.exec(texto);
  return !texto || (!!m && Number(m[1]) <= 23 && Number(m[2]) <= 59);
}

export function CampoData({ value, onChange, disabled, ...props }) {
  const [texto, setTexto] = useState(() => isoParaData(value));
  const [saiuDoCampo, setSaiuDoCampo] = useState(false);
  const seletorRef = useRef(null);

  // Mantém o texto em dia quando o valor muda por fora (abrir modal, limpar form).
  useEffect(() => {
    if (valorDaData(texto) !== (value || "")) {
      setTexto(isoParaData(value));
      setSaiuDoCampo(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  function digitar(e) {
    const novo = mascararData(e.target.value);
    setTexto(novo);
    const valor = valorDaData(novo);
    if (valor !== (value || "")) onChange(valor);
  }

  function abrirCalendario() {
    try {
      seletorRef.current?.showPicker();
    } catch {
      seletorRef.current?.focus();
    }
  }

  const invalida = saiuDoCampo && texto && !dataParaIso(texto);

  return (
    <div>
      <div style={{ position: "relative", display: "flex", gap: 6, alignItems: "center" }}>
        <input
          type="text"
          inputMode="numeric"
          placeholder="DD/MM/AAAA"
          maxLength={10}
          value={texto}
          onChange={digitar}
          onBlur={() => setSaiuDoCampo(true)}
          disabled={disabled}
          aria-invalid={invalida || undefined}
          style={invalida ? { borderColor: "#e5484d" } : undefined}
          {...props}
        />
        <button
          type="button"
          className="icon-btn"
          onClick={abrirCalendario}
          disabled={disabled}
          aria-label="Abrir calendário"
          style={{ flexShrink: 0 }}
        >
          📅
        </button>
        {/* Input nativo escondido, usado só pra abrir o seletor de calendário. */}
        <input
          ref={seletorRef}
          type="date"
          tabIndex={-1}
          aria-hidden="true"
          value={dataCompleta(value) ? value || "" : ""}
          onChange={(e) => onChange(e.target.value)}
          style={{ position: "absolute", right: 0, bottom: 0, width: 1, height: 1, padding: 0, border: 0, opacity: 0, pointerEvents: "none" }}
        />
      </div>
      {invalida && <small style={MSG_ERRO}>Data inválida — use DD/MM/AAAA.</small>}
    </div>
  );
}

export function CampoHora({ value, onChange, disabled, ...props }) {
  const [texto, setTexto] = useState(() => (value || "").slice(0, 5));
  const [saiuDoCampo, setSaiuDoCampo] = useState(false);

  useEffect(() => {
    if (texto !== (value || "").slice(0, 5)) {
      setTexto((value || "").slice(0, 5));
      setSaiuDoCampo(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  function digitar(e) {
    const novo = mascararHora(e.target.value);
    setTexto(novo);
    if (novo !== (value || "").slice(0, 5)) onChange(novo);
  }

  const invalida = saiuDoCampo && !horaValida(texto);

  return (
    <div>
      <input
        type="text"
        inputMode="numeric"
        placeholder="HH:MM"
        maxLength={5}
        value={texto}
        onChange={digitar}
        onBlur={() => setSaiuDoCampo(true)}
        disabled={disabled}
        aria-invalid={invalida || undefined}
        style={invalida ? { borderColor: "#e5484d" } : undefined}
        {...props}
      />
      {invalida && <small style={MSG_ERRO}>Hora inválida — use HH:MM (24h).</small>}
    </div>
  );
}
