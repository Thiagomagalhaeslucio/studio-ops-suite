import { formatarDuracao } from "./datas";

// Exporta uma captação salva em PDF (tabela de vídeos x critérios + relatório).
// jsPDF é carregado só no clique, para não pesar o carregamento do site.

export const ESTADO_LABEL = { pendente: "Pendente", concluido: "Concluído", nao_aplicavel: "Não se aplica" };

// Colunas = critérios usados nos checks da captação, na ordem da lista da equipe.
export function colunasDaSessao(itens, criterios) {
  const idsUsados = new Set(itens.flatMap((i) => (i.checks || []).map((c) => c.criterio)));
  const colunas = [...criterios]
    .sort((a, b) => a.ordem - b.ordem)
    .filter((c) => idsUsados.has(c.id))
    .map((c) => ({ id: c.id, nome: c.nome }));
  idsUsados.forEach((id) => {
    if (!colunas.some((c) => c.id === id)) {
      const nome = itens.flatMap((i) => i.checks || []).find((c) => c.criterio === id)?.criterio_nome || `Critério #${id}`;
      colunas.push({ id, nome });
    }
  });
  return colunas;
}

const COR_ESTADO = {
  concluido: { fill: [220, 252, 231], text: [21, 128, 61] },
  nao_aplicavel: { fill: [254, 226, 226], text: [185, 28, 28] },
  pendente: { fill: [228, 228, 231], text: [82, 82, 91] },
};

const semAcentoParaArquivo = (t) =>
  t.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase();

export async function exportarCaptacaoPdf({ sessao, clienteNome, responsavelNome, criterios, statusLabel }) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const itens = sessao.itens || [];
  const colunas = colunasDaSessao(itens, criterios);
  const doc = new jsPDF({ orientation: colunas.length > 3 ? "landscape" : "portrait", unit: "mm", format: "a4" });
  const margem = 12;
  const largura = doc.internal.pageSize.getWidth();

  const data = new Date(`${sessao.data_captacao}T12:00:00`).toLocaleDateString("pt-BR");
  const completos = itens.filter((i) => !(i.checks || []).some((c) => c.estado === "pendente")).length;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.text(`${clienteNome}${sessao.titulo ? ` — ${sessao.titulo}` : ""}`, margem, 16, { maxWidth: largura - margem * 2 });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(90);
  const linhaInfo = [`Captação de ${data}`, sessao.duracao_segundos != null && `Duração: ${formatarDuracao(sessao.duracao_segundos)}`, statusLabel, responsavelNome && `Responsável: ${responsavelNome}`, `${itens.length} vídeo(s) · ${completos} completo(s)`]
    .filter(Boolean)
    .join("  ·  ");
  doc.text(linhaInfo, margem, 23);
  doc.setTextColor(0);

  let y = 29;
  if (sessao.observacoes) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.text("Relatório da captação", margem, y);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5);
    const linhas = doc.splitTextToSize(sessao.observacoes, largura - margem * 2);
    doc.text(linhas, margem, y + 5);
    y += 5 + linhas.length * 4.3 + 4;
  }

  autoTable(doc, {
    startY: y,
    theme: "grid",
    margin: { left: margem, right: margem },
    head: [["Tema do vídeo", ...colunas.map((c) => c.nome)]],
    body: itens.map((i) => [
      i.tema_video,
      ...colunas.map((c) => ESTADO_LABEL[(i.checks || []).find((k) => k.criterio === c.id)?.estado || "pendente"]),
    ]),
    styles: { font: "helvetica", fontSize: 9, cellPadding: 1.9, valign: "middle", lineColor: [220, 220, 224], lineWidth: 0.2 },
    headStyles: { fillColor: [39, 39, 46], textColor: 255, halign: "center", fontSize: 8.5 },
    columnStyles: { 0: { halign: "left", fontStyle: "bold", textColor: [0, 0, 0], cellWidth: colunas.length > 3 ? 70 : "auto" } },
    didParseCell: (d) => {
      if (d.section === "head" && d.column.index === 0) d.cell.styles.halign = "left";
      if (d.section !== "body" || d.column.index === 0) return;
      d.cell.styles.halign = "center";
      const estado = Object.keys(ESTADO_LABEL).find((k) => ESTADO_LABEL[k] === d.cell.raw);
      const cor = COR_ESTADO[estado];
      if (cor) {
        d.cell.styles.fillColor = cor.fill;
        d.cell.styles.textColor = cor.text;
      }
    },
    didDrawPage: () => {
      doc.setFontSize(8);
      doc.setTextColor(130);
      doc.text(`Lumen Studio · página ${doc.internal.getCurrentPageInfo().pageNumber}`, margem, doc.internal.pageSize.getHeight() - 6);
    },
  });

  doc.save(`captacao-${semAcentoParaArquivo(clienteNome)}-${sessao.data_captacao}${sessao.titulo ? `-${semAcentoParaArquivo(sessao.titulo)}` : ""}.pdf`);
}
