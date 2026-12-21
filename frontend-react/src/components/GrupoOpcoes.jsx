/*
  Grupo de opções em "chips" (substitui <select> com poucas opções).
  A lista nativa do <select> é desenhada pelo sistema operacional (no Linux,
  com outra fonte e fundo branco) e não dá pra estilizar; os chips usam a
  fonte e as cores do site e mostram todas as opções de uma vez.

  opcoes: [{ key, label, cor? }] — `cor` pinta o chip selecionado (ex.: status).
  Teclado: Tab chega no grupo; setas ←/→ trocam a opção.

  multiplo: escolhe várias (valor = array de keys); cada chip liga/desliga.
*/
export default function GrupoOpcoes({ opcoes, valor, onChange, rotulo, multiplo = false }) {
  if (multiplo) {
    const marcados = valor || [];
    return (
      <div className="opcoes-grupo" role="group" aria-label={rotulo}>
        {opcoes.map((o) => {
          const ativa = marcados.includes(o.key);
          return (
            <button
              key={o.key}
              type="button"
              aria-pressed={ativa}
              className={`opcao${ativa ? " ativa" : ""}`}
              onClick={() => onChange(ativa ? marcados.filter((k) => k !== o.key) : [...marcados, o.key])}
            >
              {ativa ? "✓ " : ""}{o.label}
            </button>
          );
        })}
      </div>
    );
  }

  const indiceAtual = Math.max(0, opcoes.findIndex((o) => o.key === valor));

  function teclar(e) {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const passo = e.key === "ArrowRight" ? 1 : -1;
    const proxima = opcoes[(indiceAtual + passo + opcoes.length) % opcoes.length];
    onChange(proxima.key);
    e.currentTarget.parentElement.children[opcoes.indexOf(proxima)]?.focus();
  }

  return (
    <div className="opcoes-grupo" role="radiogroup" aria-label={rotulo}>
      {opcoes.map((o, i) => {
        const ativa = o.key === valor;
        return (
          <button
            key={o.key || "vazio"}
            type="button"
            role="radio"
            aria-checked={ativa}
            tabIndex={i === indiceAtual ? 0 : -1}
            className={`opcao${ativa ? " ativa" : ""}`}
            style={ativa && o.cor ? { borderColor: o.cor, color: o.cor, background: `${o.cor}1f` } : undefined}
            onClick={() => onChange(o.key)}
            onKeyDown={teclar}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
