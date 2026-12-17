import { toPng } from "html-to-image";
import { jsPDF } from "jspdf";
import {
  formatDecimal,
  formatNumber,
  formatPercent,
  getCategoryLabel,
  slugifyFilename,
} from "./format";
import type { GeneratedReportPayload } from "../types/api";

export type ReportDocTheme = "light" | "dark";

const TRANSPARENT_PLACEHOLDER =
  "data:image/svg+xml;charset=utf-8," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><rect width="64" height="64" rx="32" fill="#232328"/></svg>'
  );

function triggerDownload(url: string, filename: string) {
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

async function fetchAssetAsDataUrl(url: string): Promise<string | null> {
  try {
    const resp = await fetch(url);
    if (!resp.ok) return null;
    const blob = await resp.blob();
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () =>
        resolve(typeof reader.result === "string" ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

async function captureElementToPng(
  element: HTMLElement,
  backgroundColor: string
): Promise<string> {
  if (document.fonts?.ready) {
    await document.fonts.ready;
  }

  const baseOptions = {
    pixelRatio: 2,
    cacheBust: true,
    backgroundColor,
    imagePlaceholder: TRANSPARENT_PLACEHOLDER,
  };

  try {
    return await toPng(element, baseOptions);
  } catch {
    return await toPng(element, {
      ...baseOptions,
      skipFonts: true,
    });
  }
}

export async function exportReportAsPng(
  element: HTMLElement,
  title: string,
  docTheme: ReportDocTheme
): Promise<void> {
  const bgColor = docTheme === "dark" ? "#101014" : "#ffffff";
  const dataUrl = await captureElementToPng(element, bgColor);
  const filename = `${slugifyFilename(title)}.png`;
  triggerDownload(dataUrl, filename);
}

// ============================================================================
// Native A4 Vector PDF Generator (210 x 297 mm) — Crisp selectable text & charts
// ============================================================================

type Rgb = [number, number, number];

interface PdfPalette {
  pageBg: Rgb;
  headerBg: Rgb;
  headerText: Rgb;
  headerMuted: Rgb;
  accent: Rgb;
  surfaceBg: Rgb;
  zebraBg: Rgb;
  border: Rgb;
  textPrimary: Rgb;
  textSecondary: Rgb;
  textMuted: Rgb;
  barTrack: Rgb;
  barFill: Rgb;
  barPeak: Rgb;
  medalGold: Rgb;
  medalSilver: Rgb;
  medalBronze: Rgb;
}

const LIGHT_PALETTE: PdfPalette = {
  pageBg: [255, 255, 255],
  headerBg: [17, 18, 22],
  headerText: [248, 249, 250],
  headerMuted: [168, 174, 186],
  accent: [198, 158, 78],
  surfaceBg: [247, 248, 250],
  zebraBg: [249, 250, 252],
  border: [224, 228, 235],
  textPrimary: [20, 22, 28],
  textSecondary: [78, 84, 98],
  textMuted: [128, 134, 148],
  barTrack: [232, 236, 242],
  barFill: [42, 46, 56],
  barPeak: [176, 131, 42],
  medalGold: [176, 131, 42],
  medalSilver: [100, 108, 122],
  medalBronze: [148, 92, 54],
};

const DARK_PALETTE: PdfPalette = {
  pageBg: [16, 16, 20],
  headerBg: [24, 24, 30],
  headerText: [244, 244, 246],
  headerMuted: [148, 152, 164],
  accent: [216, 178, 104],
  surfaceBg: [23, 23, 29],
  zebraBg: [20, 20, 26],
  border: [44, 44, 54],
  textPrimary: [242, 242, 245],
  textSecondary: [172, 176, 188],
  textMuted: [118, 122, 134],
  barTrack: [36, 36, 45],
  barFill: [206, 208, 216],
  barPeak: [216, 178, 104],
  medalGold: [216, 178, 104],
  medalSilver: [188, 194, 204],
  medalBronze: [190, 136, 94],
};

function sanitizePdfText(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw
    .replace(/\u2022/g, "·")
    .replace(/\u2192/g, "->")
    .replace(/\u2014/g, "-")
    .replace(/\u2013/g, "-")
    .replace(/[\u{1F000}-\u{1FFFF}]/gu, "")
    .trim();
}

export async function exportReportAsPdf(
  report: GeneratedReportPayload,
  customTitle: string,
  docTheme: ReportDocTheme
): Promise<void> {
  const p = docTheme === "dark" ? DARK_PALETTE : LIGHT_PALETTE;
  const title = sanitizePdfText(customTitle || report.titulo_sugerido);
  const logoDataUrl = await fetchAssetAsDataUrl("/assets/logo_gar.png");

  const pdf = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
    compress: true,
  });

  const pageW = 210;
  const pageH = 297;
  const marginX = 14;
  const usableW = pageW - marginX * 2; // 182mm
  const footerReservedH = 14;
  const contentBottomY = pageH - footerReservedH;

  let y = 0;

  const setFill = (rgb: Rgb) => pdf.setFillColor(rgb[0], rgb[1], rgb[2]);
  const setDraw = (rgb: Rgb) => pdf.setDrawColor(rgb[0], rgb[1], rgb[2]);
  const setText = (rgb: Rgb) => pdf.setTextColor(rgb[0], rgb[1], rgb[2]);

  function paintPageBackground() {
    setFill(p.pageBg);
    pdf.rect(0, 0, pageW, pageH, "F");
  }

  function startNewPage(continuation = true) {
    pdf.addPage();
    paintPageBackground();
    if (continuation) {
      // Compact continuation header
      setFill(p.accent);
      pdf.rect(0, 0, pageW, 1.2, "F");
      setText(p.textMuted);
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(7.5);
      pdf.text("1º BPM · GRUPAMENTO DE APOIO RÁPIDO (G.A.R)", marginX, 9.5);
      pdf.setFont("helvetica", "normal");
      pdf.text(title, pageW - marginX, 9.5, { align: "right" });
      setDraw(p.border);
      pdf.setLineWidth(0.25);
      pdf.line(marginX, 12, pageW - marginX, 12);
      y = 17;
    } else {
      y = 14;
    }
  }

  function ensureSpace(neededMm: number) {
    if (y + neededMm > contentBottomY) {
      startNewPage(true);
    }
  }

  function drawSectionHeader(label: string, rightMeta?: string) {
    ensureSpace(12);
    // Accent tick mark
    setFill(p.accent);
    pdf.rect(marginX, y + 0.3, 1.6, 4.2, "F");

    setText(p.textPrimary);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(9.5);
    pdf.text(label.toUpperCase(), marginX + 3.6, y + 3.7);

    if (rightMeta) {
      setText(p.textMuted);
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(8);
      pdf.text(sanitizePdfText(rightMeta), pageW - marginX, y + 3.6, { align: "right" });
    }

    setDraw(p.border);
    pdf.setLineWidth(0.25);
    pdf.line(marginX, y + 6.2, pageW - marginX, y + 6.2);
    y += 9.5;
  }

  // ==========================================================================
  // PAGE 1 — OFFICIAL INSTITUTIONAL HEADER
  // ==========================================================================
  paintPageBackground();

  const headerH = 35;
  setFill(p.headerBg);
  pdf.rect(0, 0, pageW, headerH, "F");
  setFill(p.accent);
  pdf.rect(0, 0, pageW, 1.4, "F");

  let titleStartX = marginX;
  if (logoDataUrl) {
    try {
      pdf.addImage(logoDataUrl, "PNG", marginX, 7.5, 19.5, 19.5, undefined, "FAST");
      titleStartX = marginX + 23.5;
    } catch {
      // skip logo if browser blocks image decoding
    }
  }

  // Right stamp
  setText(p.accent);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(7.5);
  pdf.text("RELATÓRIO OFICIAL", pageW - marginX, 10.5, { align: "right" });

  setText(p.headerMuted);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(7.5);
  pdf.text(`Emitido em ${sanitizePdfText(report.gerado_em_brt)}`, pageW - marginX, 15.2, {
    align: "right",
  });

  // Left title block
  setText(p.headerMuted);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(7.5);
  pdf.text("1º BPM · GRUPAMENTO DE APOIO RÁPIDO (G.A.R)", titleStartX, 10.5);

  setText(p.headerText);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(15.5);
  const maxTitleW = pageW - marginX - titleStartX - 42;
  const wrappedTitle = pdf.splitTextToSize(title, Math.max(60, maxTitleW)) as string[];
  pdf.text(wrappedTitle[0] || title, titleStartX, 18.2);

  // Meta pills line
  const catLabel = getCategoryLabel(report.categoria);
  const filtroLabel = sanitizePdfText(report.filtro_label || "Grupamento Completo");
  const periodLabel = sanitizePdfText(report.periodo.label);
  setText(p.headerMuted);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(8.2);
  const metaLine = `${catLabel}  ·  ${filtroLabel}  ·  Período: ${periodLabel}`;
  pdf.text(metaLine, titleStartX, 25.5);

  // Bottom border line of header
  setDraw(p.border);
  pdf.setLineWidth(0.3);
  pdf.line(0, headerH, pageW, headerH);

  y = headerH + 8;

  // ==========================================================================
  // 1. EXECUTIVE KPI STRIP (4 cards)
  // ==========================================================================
  const totalApreensoes = report.kpis.total_apreensoes ?? 0;
  const totalAnuladas = report.kpis.total_apreensoes_anuladas ?? 0;
  const activePilots =
    report.kpis.pilotos_com_apreensao ??
    report.kpis.pilotos_participantes ??
    report.ranking.filter((r) => r.total_apreensoes > 0).length;
  const totalPilots = report.kpis.total_pilotos_ativos ?? report.ranking.length;
  const taxaAtividade =
    report.kpis.taxa_atividade_pct !== undefined
      ? formatPercent(report.kpis.taxa_atividade_pct)
      : totalPilots > 0
        ? formatPercent((activePilots / totalPilots) * 100)
        : "-";
  const mediaPiloto =
    report.kpis.media_por_piloto !== undefined
      ? formatDecimal(report.kpis.media_por_piloto, 1)
      : activePilots > 0
        ? formatDecimal(totalApreensoes / activePilots, 1)
        : "0,0";

  const kpiCards = [
    {
      label: "APREENSÕES ATIVAS",
      value: formatNumber(totalApreensoes),
      sub: totalAnuladas > 0 ? `${formatNumber(totalAnuladas)} anuladas no recorte` : "Boletins válidos",
      highlight: true,
    },
    {
      label: "PILOTOS ATUANTES",
      value: formatNumber(activePilots),
      sub: totalPilots > 0 ? `de ${formatNumber(totalPilots)} no efetivo ativo` : "Integrantes com registro",
      highlight: false,
    },
    {
      label: "TAXA DE ATIVIDADE",
      value: taxaAtividade,
      sub: "Participação operacional",
      highlight: false,
    },
    {
      label: "MÉDIA POR PILOTO",
      value: mediaPiloto,
      sub: "Boletins por integrante",
      highlight: false,
    },
  ];

  const kpiGap = 3.5;
  const kpiW = (usableW - kpiGap * 3) / 4;
  const kpiH = 22.5;

  kpiCards.forEach((card, idx) => {
    const x = marginX + idx * (kpiW + kpiGap);
    setFill(p.surfaceBg);
    setDraw(p.border);
    pdf.setLineWidth(0.25);
    pdf.roundedRect(x, y, kpiW, kpiH, 1.8, 1.8, "FD");

    if (card.highlight) {
      setFill(p.accent);
      pdf.rect(x + 0.5, y, kpiW - 1, 0.9, "F");
    }

    setText(p.textMuted);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(6.6);
    pdf.text(card.label, x + 3.5, y + 5.6);

    setText(p.textPrimary);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(16);
    pdf.text(card.value, x + 3.5, y + 14.2);

    setText(p.textMuted);
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(6.8);
    pdf.text(card.sub, x + 3.5, y + 19.2);
  });

  y += kpiH + 9;

  // ==========================================================================
  // 2. VECTOR TIMELINE CHART
  // ==========================================================================
  if (report.serie_temporal.length > 0) {
    const maxSerie = report.serie_temporal.reduce((m, pt) => Math.max(m, pt.quantidade), 0);
    drawSectionHeader(
      "Evolução temporal no período",
      `Pico: ${formatNumber(maxSerie)} / ${report.periodo.tipo === "24h" ? "hora" : "dia"}`
    );

    const chartBoxH = 38;
    ensureSpace(chartBoxH + 6);

    setFill(p.surfaceBg);
    setDraw(p.border);
    pdf.setLineWidth(0.25);
    pdf.roundedRect(marginX, y, usableW, chartBoxH, 1.8, 1.8, "FD");

    const padL = 11;
    const padR = 5;
    const padT = 7;
    const padB = 8;
    const plotX = marginX + padL;
    const plotY = y + padT;
    const plotW = usableW - padL - padR;
    const plotH = chartBoxH - padT - padB;

    // Horizontal gridlines (0, mid, max)
    const ticks = maxSerie > 0 ? [0, Math.ceil(maxSerie / 2), maxSerie] : [0, 1];
    ticks.forEach((val, idx) => {
      const ratio = maxSerie > 0 ? val / maxSerie : idx === 0 ? 0 : 1;
      const ly = plotY + plotH - ratio * plotH;
      setDraw(p.border);
      pdf.setLineWidth(0.18);
      pdf.line(plotX, ly, plotX + plotW, ly);

      setText(p.textMuted);
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(6.5);
      pdf.text(String(val), plotX - 2, ly + 1.2, { align: "right" });
    });

    // Bars
    const pts = report.serie_temporal;
    const slotW = plotW / pts.length;
    const barW = Math.min(8.5, Math.max(1.4, slotW * 0.56));
    const labelStep = Math.max(1, Math.ceil(pts.length / 8));

    pts.forEach((pt, idx) => {
      const cx = plotX + idx * slotW + slotW / 2;
      const bx = cx - barW / 2;
      const barH =
        maxSerie > 0 && pt.quantidade > 0
          ? Math.max(2, (pt.quantidade / maxSerie) * plotH)
          : 0.7;
      const by = plotY + plotH - barH;

      const isPeak = pt.quantidade > 0 && pt.quantidade === maxSerie;
      setFill(pt.quantidade === 0 ? p.barTrack : isPeak ? p.barPeak : p.barFill);
      pdf.roundedRect(bx, by, barW, barH, 0.6, 0.6, "F");

      // Show numeric value above positive bars when bars aren't ultra-dense
      if (pt.quantidade > 0 && pts.length <= 31) {
        setText(isPeak ? p.barPeak : p.textPrimary);
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(6.8);
        pdf.text(String(pt.quantidade), cx, by - 1.3, { align: "center" });
      }

      // X-axis date ticks
      const isEdge = idx === 0 || idx === pts.length - 1;
      if (isEdge || idx % labelStep === 0) {
        setText(p.textMuted);
        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(6.5);
        pdf.text(sanitizePdfText(pt.data), cx, plotY + plotH + 4.8, { align: "center" });
      }
    });

    y += chartBoxH + 8;
  }

  // ==========================================================================
  // 3. PRODUCTIVITY RANKING TABLE
  // ==========================================================================
  if (report.ranking.length > 0) {
    const rankRows = report.ranking.slice(0, 15);
    const totalRankCount = report.ranking.reduce((s, r) => s + r.total_apreensoes, 0);
    const maxRank = rankRows[0]?.total_apreensoes ?? 1;

    drawSectionHeader(
      "Ranking de produtividade",
      `Top ${rankRows.length} ${rankRows.length === 1 ? "integrante" : "integrantes"}`
    );

    const drawRankingHeader = () => {
      setFill(p.surfaceBg);
      setDraw(p.border);
      pdf.setLineWidth(0.25);
      pdf.rect(marginX, y, usableW, 7, "FD");
      setText(p.textMuted);
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(7.2);
      pdf.text("POS.", marginX + 3, y + 4.7);
      pdf.text("PILOTO (QRA)", marginX + 16, y + 4.7);
      pdf.text("CARGO INTERNO", marginX + 94, y + 4.7);
      pdf.text("PARTICIPAÇÃO", marginX + 138, y + 4.7);
      pdf.text("APREENSÕES", pageW - marginX - 3, y + 4.7, { align: "right" });
      y += 7;
    };

    ensureSpace(16);
    drawRankingHeader();

    rankRows.forEach((item, idx) => {
      const rowH = 7.4;
      if (y + rowH > contentBottomY) {
        startNewPage(true);
        drawRankingHeader();
      }

      if (idx % 2 === 1) {
        setFill(p.zebraBg);
        pdf.rect(marginX, y, usableW, rowH, "F");
      }

      setDraw(p.border);
      pdf.setLineWidth(0.15);
      pdf.line(marginX, y + rowH, pageW - marginX, y + rowH);

      // Position badge
      const posColor =
        item.posicao === 1
          ? p.medalGold
          : item.posicao === 2
            ? p.medalSilver
            : item.posicao === 3
              ? p.medalBronze
              : p.textMuted;
      setText(posColor);
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(8.2);
      pdf.text(String(item.posicao).padStart(2, "0"), marginX + 3, y + 4.9);

      // Pilot name
      setText(p.textPrimary);
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(8.2);
      const nameStr = pdf.splitTextToSize(sanitizePdfText(item.apelido_oficial), 74)[0] || "";
      pdf.text(nameStr, marginX + 16, y + 4.9);

      // Cargo
      setText(p.textSecondary);
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(8);
      const cargoStr = sanitizePdfText(item.cargo_interno || "-");
      pdf.text(cargoStr, marginX + 94, y + 4.9);

      // Mini bar + %
      const sharePct =
        totalRankCount > 0 ? Math.round((item.total_apreensoes / totalRankCount) * 100) : 0;
      const barMaxW = 19;
      const barFillW = maxRank > 0 ? Math.max(1.2, (item.total_apreensoes / maxRank) * barMaxW) : 0;
      setFill(p.barTrack);
      pdf.roundedRect(marginX + 138, y + 3.0, barMaxW, 1.8, 0.5, 0.5, "F");
      setFill(item.posicao === 1 ? p.accent : p.barFill);
      pdf.roundedRect(marginX + 138, y + 3.0, barFillW, 1.8, 0.5, 0.5, "F");

      setText(p.textMuted);
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(7.4);
      pdf.text(`${sharePct}%`, marginX + 159.5, y + 4.9);

      // Count
      setText(p.textPrimary);
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(8.6);
      pdf.text(formatNumber(item.total_apreensoes), pageW - marginX - 3, y + 4.9, {
        align: "right",
      });

      y += rowH;
    });

    y += 8;
  }

  // ==========================================================================
  // 4. ANALYTICAL BREAKDOWN (2 balanced columns — readable, never squished)
  // ==========================================================================
  const qruItems = report.por_qru.slice(0, 8);
  const vehItems = report.por_veiculo.slice(0, 6);
  const apoioItems = report.por_apoio.slice(0, 6);

  const drawBarCard = (
    x: number,
    startY: number,
    w: number,
    cardTitle: string,
    items: { label: string; count: number }[],
    emptyText: string
  ): number => {
    const rowStep = 7.4;
    const headerPart = 9.5;
    const bodyH = items.length > 0 ? items.length * rowStep + 2 : 10;
    const totalH = headerPart + bodyH;

    setFill(p.surfaceBg);
    setDraw(p.border);
    pdf.setLineWidth(0.25);
    pdf.roundedRect(x, startY, w, totalH, 1.8, 1.8, "FD");

    setText(p.textPrimary);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(8.2);
    pdf.text(cardTitle.toUpperCase(), x + 4, startY + 6);

    if (items.length === 0) {
      setText(p.textMuted);
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(7.8);
      pdf.text(emptyText, x + 4, startY + 13.5);
      return totalH;
    }

    const maxVal = items.reduce((m, i) => Math.max(m, i.count), 1);
    const sumVal = items.reduce((s, i) => s + i.count, 0);
    const innerW = w - 8;

    items.forEach((it, idx) => {
      const ry = startY + headerPart + idx * rowStep;
      const pct = sumVal > 0 ? Math.round((it.count / sumVal) * 100) : 0;

      setText(p.textPrimary);
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(8);
      const clipped = pdf.splitTextToSize(sanitizePdfText(it.label), innerW - 22)[0] || "";
      pdf.text(clipped, x + 4, ry + 3.2);

      setText(p.textMuted);
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(7.2);
      pdf.text(`${pct}%`, x + w - 12, ry + 3.2, { align: "right" });

      setText(p.textPrimary);
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(8.2);
      pdf.text(formatNumber(it.count), x + w - 4, ry + 3.2, { align: "right" });

      // Vector bar
      const fillW = Math.max(2, (it.count / maxVal) * innerW);
      setFill(p.barTrack);
      pdf.roundedRect(x + 4, ry + 4.7, innerW, 1.5, 0.5, 0.5, "F");
      setFill(idx === 0 ? p.accent : p.barFill);
      pdf.roundedRect(x + 4, ry + 4.7, fillW, 1.5, 0.5, 0.5, "F");
    });

    return totalH;
  };

  drawSectionHeader("Análise operacional", "Naturezas, veículos e apoios");

  const colGap = 4.5;
  const colW = (usableW - colGap) / 2;

  const estLeftH = 9.5 + (qruItems.length > 0 ? qruItems.length * 7.4 + 2 : 10);
  const estRightH =
    9.5 + (vehItems.length > 0 ? vehItems.length * 7.4 + 2 : 10) +
    4 +
    9.5 + (apoioItems.length > 0 ? apoioItems.length * 7.4 + 2 : 10);

  // If the 2-column block won't fit on remaining page, move cleanly to next page
  ensureSpace(Math.min(Math.max(estLeftH, estRightH), 95));

  const leftStartY = y;
  const leftH = drawBarCard(
    marginX,
    leftStartY,
    colW,
    "Crimes / QRUs",
    qruItems.map((i) => ({ label: i.nome, count: i.quantidade })),
    "Sem ocorrências registradas."
  );

  // Also put Cargo Distribution under QRUs on the left column if it balances well
  let leftTotalH = leftH;
  if (report.por_cargo.length > 0) {
    const cargoSorted = [...report.por_cargo].sort((a, b) => b.ordem - a.ordem);
    const cargoCardY = leftStartY + leftH + 4;
    const cargoH = drawBarCard(
      marginX,
      cargoCardY,
      colW,
      "Participações por cargo interno",
      cargoSorted.map((c) => ({ label: c.nome, count: c.quantidade })),
      "Sem participações registradas."
    );
    leftTotalH = leftH + 4 + cargoH;
  }

  const rightX = marginX + colW + colGap;
  const vehH = drawBarCard(
    rightX,
    leftStartY,
    colW,
    "Veículos mais apreendidos",
    vehItems.map((v) => ({ label: v.veiculo, count: v.quantidade })),
    "Sem veículos registrados."
  );
  const apoioH = drawBarCard(
    rightX,
    leftStartY + vehH + 4,
    colW,
    "Grupamentos de apoio",
    apoioItems.map((a) => ({ label: a.nome, count: a.quantidade })),
    "Sem apoios no período."
  );
  const rightTotalH = vehH + 4 + apoioH;

  y = leftStartY + Math.max(leftTotalH, rightTotalH) + 8.5;

  // ==========================================================================
  // 5. FULL SEIZURES LOG TABLE (auto-paginated, repeating table header)
  // ==========================================================================
  drawSectionHeader(
    "Relação oficial de boletins",
    `${formatNumber(report.apreensoes.length)} ${report.apreensoes.length === 1 ? "registro" : "registros"}`
  );

  if (report.apreensoes.length === 0) {
    ensureSpace(14);
    setFill(p.surfaceBg);
    setDraw(p.border);
    pdf.setLineWidth(0.25);
    pdf.roundedRect(marginX, y, usableW, 12, 1.6, 1.6, "FD");
    setText(p.textMuted);
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(8.2);
    pdf.text("Nenhum boletim de apreensão encontrado para os filtros aplicados.", pageW / 2, y + 7.2, {
      align: "center",
    });
    y += 16;
  } else {
    // Column offsets across 182mm: Code(17), Date(27), Vehicle(28), QRUs(48), Team(62)
    const colCodX = marginX + 2.5;
    const colDateX = marginX + 18;
    const colVehX = marginX + 46;
    const colQruX = marginX + 74;
    const colTeamX = marginX + 122;

    const drawSeizuresHeader = () => {
      setFill(p.surfaceBg);
      setDraw(p.border);
      pdf.setLineWidth(0.25);
      pdf.rect(marginX, y, usableW, 7, "FD");
      setText(p.textMuted);
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(7);
      pdf.text("CÓDIGO", colCodX, y + 4.7);
      pdf.text("DATA (BRT)", colDateX, y + 4.7);
      pdf.text("VEÍCULO", colVehX, y + 4.7);
      pdf.text("CRIME / QRU", colQruX, y + 4.7);
      pdf.text("EQUIPE (G.A.R)", colTeamX, y + 4.7);
      y += 7;
    };

    ensureSpace(18);
    drawSeizuresHeader();

    report.apreensoes.forEach((ap, idx) => {
      const qruStr = sanitizePdfText(ap.qrus.length > 0 ? ap.qrus.join(", ") : "-");
      const teamStr = sanitizePdfText(
        ap.participantes.length > 0
          ? ap.participantes.map((m) => m.apelido).join(", ")
          : ap.registrado_por.apelido
      );
      const vehStr = sanitizePdfText(ap.veiculo);

      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(7.6);
      const vehLines = pdf.splitTextToSize(vehStr, 26) as string[];
      const qruLines = pdf.splitTextToSize(qruStr, 46) as string[];
      const teamLines = pdf.splitTextToSize(teamStr, 58) as string[];

      const maxLines = Math.max(1, vehLines.length, qruLines.length, teamLines.length);
      const lineStep = 3.6;
      const rowH = Math.max(6.8, maxLines * lineStep + 3.0);

      if (y + rowH > contentBottomY) {
        startNewPage(true);
        drawSeizuresHeader();
      }

      if (idx % 2 === 1) {
        setFill(p.zebraBg);
        pdf.rect(marginX, y, usableW, rowH, "F");
      }

      setDraw(p.border);
      pdf.setLineWidth(0.15);
      pdf.line(marginX, y + rowH, pageW - marginX, y + rowH);

      const textBaseY = y + 4.5;

      setText(p.textPrimary);
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(7.8);
      pdf.text(sanitizePdfText(ap.codigo), colCodX, textBaseY);

      setText(p.textSecondary);
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(7.4);
      pdf.text(sanitizePdfText(ap.data_brt), colDateX, textBaseY);

      setText(p.textPrimary);
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(7.6);
      vehLines.forEach((line, li) => pdf.text(line, colVehX, textBaseY + li * lineStep));

      setText(p.textSecondary);
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(7.5);
      qruLines.forEach((line, li) => pdf.text(line, colQruX, textBaseY + li * lineStep));
      teamLines.forEach((line, li) => pdf.text(line, colTeamX, textBaseY + li * lineStep));

      y += rowH;
    });

    y += 9;
  }

  // ==========================================================================
  // 6. INSTITUTIONAL SIGNATURE / AUTHENTICATION BLOCK
  // ==========================================================================
  ensureSpace(22);
  setDraw(p.border);
  pdf.setLineWidth(0.25);
  pdf.line(marginX, y + 9, marginX + 66, y + 9);

  setText(p.textPrimary);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(7.8);
  pdf.text("Comando do Grupamento de Apoio Rápido", marginX, y + 13);

  setText(p.textMuted);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(7);
  pdf.text("1º BPM · Relatório emitido eletronicamente pelo Painel Tático", marginX, y + 16.5);

  setText(p.textMuted);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(7.2);
  pdf.text(`Data/Hora BRT: ${sanitizePdfText(report.gerado_em_brt)}`, pageW - marginX, y + 13, {
    align: "right",
  });

  // ==========================================================================
  // 7. FOOTER ON EVERY PAGE
  // ==========================================================================
  const totalPages = pdf.getNumberOfPages();
  for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
    pdf.setPage(pageNum);
    setDraw(p.border);
    pdf.setLineWidth(0.2);
    pdf.line(marginX, pageH - 10.5, pageW - marginX, pageH - 10.5);

    setText(p.textMuted);
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(7.2);
    pdf.text("1º BPM · GRUPAMENTO DE APOIO RÁPIDO (G.A.R) · DOCUMENTO OFICIAL", marginX, pageH - 6.2);
    pdf.text(`Página ${pageNum} de ${totalPages}`, pageW - marginX, pageH - 6.2, {
      align: "right",
    });
  }

  const filename = `${slugifyFilename(title)}.pdf`;
  pdf.save(filename);
}
