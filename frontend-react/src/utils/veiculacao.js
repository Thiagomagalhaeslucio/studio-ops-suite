/*
  Veiculação = onde o conteúdo vai ser publicado (decisão de 12/10/2026).
  O campo `veiculacao` do Conteudo é texto no backend; guardamos as redes
  escolhidas separadas por vírgula (ex.: "instagram,facebook").
*/
export const CANAIS = [
  { key: "instagram", label: "Instagram" },
  { key: "facebook", label: "Facebook" },
  { key: "tiktok", label: "TikTok" },
  { key: "google", label: "Google Meu Negócio" },
  { key: "ifood", label: "iFood" },
  { key: "cardapio", label: "Cardápio digital" },
  { key: "whatsapp", label: "WhatsApp" },
];

const ROTULO = Object.fromEntries(CANAIS.map((c) => [c.key, c.label]));

export const lerCanais = (texto) => (texto || "").split(",").map((c) => c.trim()).filter(Boolean);
export const juntarCanais = (lista) => CANAIS.map((c) => c.key).filter((k) => lista.includes(k)).join(",");
export const nomesCanais = (texto) => lerCanais(texto).map((k) => ROTULO[k] || k).join(", ");
