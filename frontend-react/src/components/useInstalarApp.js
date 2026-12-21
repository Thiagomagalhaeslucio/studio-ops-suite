import { useEffect, useState } from "react";

/*
  Controla o botão "Instalar aplicativo" (PWA).
  O navegador dispara `beforeinstallprompt` quando o site é instalável (Chrome/Edge,
  desktop e Android). Guardamos o evento para abrir o diálogo quando a pessoa clicar.
  Safari/iPhone não dispara esse evento: lá a instalação é por Compartilhar > Adicionar à Tela de Início.
*/
let eventoGuardado = null;

export default function useInstalarApp() {
  const [evento, setEvento] = useState(eventoGuardado);

  useEffect(() => {
    const aoOferecer = (e) => {
      e.preventDefault();
      eventoGuardado = e;
      setEvento(e);
    };
    const aoInstalar = () => {
      eventoGuardado = null;
      setEvento(null);
    };
    window.addEventListener("beforeinstallprompt", aoOferecer);
    window.addEventListener("appinstalled", aoInstalar);
    return () => {
      window.removeEventListener("beforeinstallprompt", aoOferecer);
      window.removeEventListener("appinstalled", aoInstalar);
    };
  }, []);

  async function instalar() {
    if (!evento) return;
    evento.prompt();
    await evento.userChoice;
    eventoGuardado = null;
    setEvento(null);
  }

  return { podeInstalar: !!evento, instalar };
}
