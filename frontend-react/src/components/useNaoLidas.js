import { useEffect, useRef, useState } from "react";
import { buscarTodos } from "../api/client";

/*
  Notificações não lidas do usuário logado (menu lateral).
  GET /api/notificacoes/?lida=false a cada 60s (R8). Se a rota ainda não
  existir (404), para de perguntar. A tela de Notificações dispara o evento
  EVENTO_NOTIFICACOES depois de marcar como lida, pra atualizar na hora.

  Avisos de atraso (tipo "conteudo_atrasado") são de baixa prioridade: não
  entram no número do menu (só viram uma bolinha) e cada pessoa pode
  escondê-los nas Preferências — assim não abafam os avisos importantes.
*/
export const EVENTO_NOTIFICACOES = "lumen:notificacoes-mudaram";

export const ehAtraso = (n) => n.tipo === "conteudo_atrasado";

export function avisarNotificacoesMudaram() {
  window.dispatchEvent(new Event(EVENTO_NOTIFICACOES));
}

// Preferência guardada neste navegador, por usuário (até existir no backend).
const chavePreferencia = (usuarioId) => `lumen.pref.mostrarAtrasos.${usuarioId ?? "anon"}`;

export function lerMostrarAtrasos(usuarioId) {
  try {
    return localStorage.getItem(chavePreferencia(usuarioId)) !== "nao";
  } catch {
    return true;
  }
}

export function salvarMostrarAtrasos(usuarioId, mostrar) {
  try {
    localStorage.setItem(chavePreferencia(usuarioId), mostrar ? "sim" : "nao");
  } catch {
    // sem localStorage: vale só até recarregar
  }
  avisarNotificacoesMudaram();
}

export default function useNaoLidas(usuarioId) {
  const [contagem, setContagem] = useState({ importantes: 0, atrasos: 0, mostrarAtrasos: true });
  const ultimo = useRef(null);

  useEffect(() => {
    let parado = false;
    let timer;
    async function contar() {
      try {
        const lista = await buscarTodos("/notificacoes/", { lida: false });
        if (parado) return;
        setContagem({
          importantes: lista.filter((n) => !ehAtraso(n)).length,
          atrasos: lista.filter(ehAtraso).length,
          mostrarAtrasos: lerMostrarAtrasos(usuarioId),
        });
      } catch (err) {
        if (err?.response?.status === 404) {
          parado = true; // backend ainda sem notificações
          clearInterval(timer);
        }
      }
    }
    contar();
    timer = setInterval(contar, 60000);
    window.addEventListener(EVENTO_NOTIFICACOES, contar);
    return () => {
      parado = true;
      clearInterval(timer);
      window.removeEventListener(EVENTO_NOTIFICACOES, contar);
    };
  }, [usuarioId]);

  // `chegouNova` fica true por um instante quando aumentam os avisos importantes (dispara a animação).
  const [chegouNova, setChegouNova] = useState(false);
  useEffect(() => {
    if (ultimo.current !== null && contagem.importantes > ultimo.current) {
      setChegouNova(true);
      const t = setTimeout(() => setChegouNova(false), 1600);
      ultimo.current = contagem.importantes;
      return () => clearTimeout(t);
    }
    ultimo.current = contagem.importantes;
    return undefined;
  }, [contagem.importantes]);

  return { ...contagem, chegouNova };
}
