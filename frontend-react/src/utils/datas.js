// 1 casa decimal com vírgula e singular/plural: 3.5 -> "3,5 dias", 1 -> "1 dia".
export function formatarDias(n) {
  if (n === null || n === undefined) return "—";
  const texto = String(Number(n.toFixed(1))).replace(".", ",");
  return `${texto} ${n === 1 ? "dia" : "dias"}`;
}

// "outubro de 2026" -> "Outubro de 2026" (o text-transform: capitalize deixava "Outubro De 2026").
export function formatarMesAno(data) {
  const texto = data.toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

// Duração em segundos -> "2h 20m", "45m" ou "menos de 1m" (tempo de gravação de uma captação).
export function formatarDuracao(segundos) {
  if (segundos === null || segundos === undefined) return "";
  const minutos = Math.floor(segundos / 60);
  if (minutos < 1) return "menos de 1m";
  const h = Math.floor(minutos / 60);
  const m = minutos % 60;
  return h ? `${h}h ${String(m).padStart(2, "0")}m` : `${m}m`;
}

// Cronômetro: segundos -> "01:05:09".
export function formatarCronometro(segundos) {
  const s = Math.max(0, Math.floor(segundos));
  const p = (n) => String(n).padStart(2, "0");
  return `${p(Math.floor(s / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`;
}
