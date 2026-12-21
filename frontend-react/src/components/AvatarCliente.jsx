import "./AvatarCliente.css";

// Cada cliente tem sempre a mesma cor, em qualquer tela. Sem cor escolhida, o matiz anda 137,5° (ângulo áureo)
// por id: clientes cadastrados em sequência ficam bem diferentes entre si, sem lista fixa de cores.
// `cor` (#RRGGBB, opcional) é a cor escolhida pela equipe no cadastro do cliente.
export function corDoCliente(id, cor) {
  if (cor) return `linear-gradient(135deg, ${cor}, color-mix(in srgb, ${cor} 62%, #000))`;
  const matiz = Math.round(((Number(id) || 0) * 137.508) % 360);
  return `linear-gradient(135deg, hsl(${matiz} 68% 56%), hsl(${(matiz + 18) % 360} 70% 42%))`;
}

// Quadradinho com as iniciais do cliente (versão pequena do avatar do topo da página do cliente).
export default function AvatarCliente({ id, nome, cor, tamanho = 22 }) {
  return (
    <span
      className="avatar-cliente"
      aria-hidden="true"
      style={{ width: tamanho, height: tamanho, fontSize: Math.round(tamanho * 0.42), borderRadius: Math.round(tamanho * 0.27), background: corDoCliente(id, cor) }}
    >
      {(nome || "?").slice(0, 2).toUpperCase()}
    </span>
  );
}
