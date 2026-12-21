import { useEffect, useRef, useState } from "react";
import { corDoCliente } from "./AvatarCliente";
import { IconeLapis } from "./Icones";
import "./EscolherCorCliente.css";

const PALETA = [
  "#EF4444", "#F97316", "#F59E0B", "#EAB308", "#84CC16", "#22C55E",
  "#14B8A6", "#06B6D4", "#3B82F6", "#6366F1", "#8B5CF6", "#D946EF",
  "#EC4899", "#F43F5E", "#78716C", "#475569",
];

/*
  Avatar do cliente (iniciais) que vira botão: ao passar o mouse aparece um lápis sobre uma sombra
  translúcida e, ao clicar, abre as cores. Em tela de toque (tablet) o lápis fica sempre visível.
  `onSalvar(cor)` recebe "#RRGGBB" ou "" (volta para a cor automática) e devolve uma Promise.

  Atenção: o seletor nativo de cor dispara "input" a cada movimento do mouse e "change" UMA vez, quando
  a escolha é confirmada. Por isso "Outra cor" mostra só a PRÉVIA enquanto arrasta (evento "input") e
  SALVA no "change", no botão "Aplicar" ou ao fechar o quadro com uma cor pendente. Salvar a cada "input"
  mandava vários PATCH ao mesmo tempo (fora de ordem); exigir só o "Aplicar" deixava a prévia parecer
  salva sem estar (a cor antiga voltava ao sair da tela). Só o Esc cancela e volta à cor anterior.
*/
export default function EscolherCorCliente({ cliente, iniciais, onSalvar }) {
  const [aberto, setAberto] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const [previa, setPrevia] = useState(null); // cor mostrada no avatar antes de o servidor confirmar (null = a salva)
  const [outra, setOutra] = useState(null); // cor escolhida no seletor livre, ainda não aplicada
  const raiz = useRef(null);
  const campoCor = useRef(null);
  const pendente = useRef(null); // cor do seletor livre ainda não salva (lida pelos ouvintes de evento)
  const salvar = useRef(null); // sempre aponta para o `escolher` mais recente

  useEffect(() => { pendente.current = outra; }, [outra]);

  // "change" nativo = a pessoa confirmou a cor no seletor: salva uma vez.
  useEffect(() => {
    const campo = campoCor.current;
    if (!aberto || !campo) return undefined;
    const confirmou = () => salvar.current?.(campo.value.toUpperCase());
    campo.addEventListener("change", confirmou);
    return () => campo.removeEventListener("change", confirmou);
  }, [aberto]);

  useEffect(() => {
    if (!aberto) return undefined;
    // Clicou fora: se há cor pendente no seletor livre, salva em vez de perder (o avatar já mostra a prévia).
    const fora = (e) => {
      if (!raiz.current || raiz.current.contains(e.target)) return;
      if (pendente.current) salvar.current?.(pendente.current);
      else setAberto(false);
    };
    const esc = (e) => { if (e.key === "Escape") { setOutra(null); setAberto(false); } };
    document.addEventListener("mousedown", fora);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", fora); document.removeEventListener("keydown", esc); };
  }, [aberto]);

  async function escolher(cor) {
    if (salvando) return; // uma gravação por vez
    setSalvando(true);
    setErro("");
    setPrevia(cor); // o avatar já muda na hora, sem esperar o servidor
    try {
      await onSalvar(cor);
      setOutra(null);
      setAberto(false);
    } catch {
      setErro("Não foi possível salvar a cor. Tente de novo.");
    } finally {
      setPrevia(null); // volta a valer a cor salva (que já é a nova, se deu certo)
      setSalvando(false);
    }
  }

  salvar.current = escolher;
  const atual = (cliente.cor || "").toUpperCase();
  const exibida = outra ?? previa ?? cliente.cor;

  return (
    <div className="escolher-cor" ref={raiz}>
      <button
        type="button"
        className="cliente-topo-avatar escolher-cor-botao"
        style={{ background: corDoCliente(cliente.id, exibida) }}
        aria-label="Mudar a cor do cliente"
        aria-expanded={aberto}
        title="Mudar a cor do cliente"
        onClick={() => setAberto((a) => !a)}
      >
        <span className="escolher-cor-iniciais">{iniciais}</span>
        <span className="escolher-cor-lapis" aria-hidden="true"><IconeLapis tamanho={20} /></span>
      </button>
      {aberto && (
        <div className="escolher-cor-popover" role="dialog" aria-label="Escolher a cor do cliente">
          <strong>Cor do cliente</strong>
          <div className="escolher-cor-grade">
            {PALETA.map((cor) => (
              <button
                key={cor}
                type="button"
                className={`escolher-cor-amostra${atual === cor ? " ativa" : ""}`}
                style={{ background: cor }}
                aria-label={`Usar a cor ${cor}`}
                aria-pressed={atual === cor}
                disabled={salvando}
                onClick={() => escolher(cor)}
              />
            ))}
          </div>
          <div className="escolher-cor-outra">
            <label>
              Outra cor
              <input ref={campoCor} type="color" value={outra || atual || "#3B82F6"} onChange={(e) => setOutra(e.target.value.toUpperCase())} />
            </label>
            {outra && outra !== atual && (
              <button type="button" className="escolher-cor-aplicar" disabled={salvando} onClick={() => escolher(outra)}>
                {salvando ? "Salvando..." : "Aplicar"}
              </button>
            )}
          </div>
          <button type="button" className="link-btn" disabled={salvando || !cliente.cor} onClick={() => escolher("")}>
            Voltar para a cor automática
          </button>
          {erro && <span className="escolher-cor-erro" role="alert">{erro}</span>}
        </div>
      )}
    </div>
  );
}
