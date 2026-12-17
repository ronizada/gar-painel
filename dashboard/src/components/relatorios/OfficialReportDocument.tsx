import { forwardRef } from "react";
import {
  formatDecimal,
  formatNumber,
  formatPercent,
  getCategoryLabel,
} from "../../lib/format";
import type { ReportDocTheme } from "../../lib/exportReport";
import type { GeneratedReportPayload } from "../../types/api";
import { PilotAvatar } from "../ui/PilotAvatar";

interface OfficialReportDocumentProps {
  report: GeneratedReportPayload;
  customTitle?: string;
  docTheme?: ReportDocTheme;
}

/**
 * Editorial A4 Sheet Preview (820px crisp paper width — matches the native A4 vector PDF).
 * Supports both "light" (Official A4 Paper) and "dark" (Tactical Obsidian) document styles.
 */
export const OfficialReportDocument = forwardRef<HTMLDivElement, OfficialReportDocumentProps>(
  function OfficialReportDocument({ report, customTitle, docTheme = "light" }, ref) {
    const isLight = docTheme === "light";
    const title = (customTitle && customTitle.trim()) || report.titulo_sugerido;
    const totalApreensoes = report.kpis.total_apreensoes ?? 0;
    const totalAnuladas = report.kpis.total_apreensoes_anuladas ?? 0;
    const activePilots =
      report.kpis.pilotos_com_apreensao ??
      report.kpis.pilotos_participantes ??
      report.ranking.filter((r) => r.total_apreensoes > 0).length;
    const totalPilots = report.kpis.total_pilotos_ativos ?? report.ranking.length;

    const maxQru = report.por_qru.reduce((m, i) => Math.max(m, i.quantidade), 0);
    const sumQru = report.por_qru.reduce((s, i) => s + i.quantidade, 0);
    const maxVehicle = report.por_veiculo.reduce((m, i) => Math.max(m, i.quantidade), 0);
    const sumVehicle = report.por_veiculo.reduce((s, i) => s + i.quantidade, 0);
    const maxApoio = report.por_apoio.reduce((m, i) => Math.max(m, i.quantidade), 0);
    const sumApoio = report.por_apoio.reduce((s, i) => s + i.quantidade, 0);
    const maxSerie = report.serie_temporal.reduce((m, i) => Math.max(m, i.quantidade), 0);
    const totalRankCount = report.ranking.reduce((s, r) => s + r.total_apreensoes, 0);
    const maxRank = report.ranking[0]?.total_apreensoes ?? 1;

    const sortedCargos = [...report.por_cargo].sort((a, b) => b.ordem - a.ordem);
    const maxCargo = sortedCargos.reduce((m, c) => Math.max(m, c.quantidade), 0);
    const sumCargo = sortedCargos.reduce((s, c) => s + c.quantidade, 0);

    // Theme tokens scoped cleanly to the A4 sheet so Official Paper renders white even in Dark Mode
    const sheetBg = isLight ? "#ffffff" : "#101014";
    const headerBg = isLight ? "#111216" : "#18181e";
    const accent = isLight ? "#c69e4e" : "#d8b268";
    const surfaceBg = isLight ? "#f7f8fa" : "#17171d";
    const zebraBg = isLight ? "#f9fafc" : "#14141a";
    const borderCol = isLight ? "#e2e6ee" : "#2a2a34";
    const textPrimary = isLight ? "#14161c" : "#f2f2f5";
    const textSecondary = isLight ? "#4e5462" : "#acb0bc";
    const textMuted = isLight ? "#808694" : "#767a86";
    const barTrack = isLight ? "#e8ecf2" : "#24242d";
    const barFill = isLight ? "#2a2e38" : "#ced0d8";

    const sectionTitle = (label: string, rightMeta?: string) => (
      <div
        className="mb-3 flex items-center justify-between border-b pb-2"
        style={{ borderColor: borderCol }}
      >
        <div className="flex items-center gap-2">
          <span
            className="inline-block h-3.5 w-[3px] rounded-[1px]"
            style={{ backgroundColor: accent }}
          />
          <h3
            className="font-display text-xs font-bold uppercase tracking-[0.08em]"
            style={{ color: textPrimary }}
          >
            {label}
          </h3>
        </div>
        {rightMeta && (
          <span className="font-mono-tabular text-[11px]" style={{ color: textMuted }}>
            {rightMeta}
          </span>
        )}
      </div>
    );

    const renderBreakdownCard = (
      cardTitle: string,
      items: { label: string; count: number }[],
      maxVal: number,
      sumVal: number,
      emptyText: string
    ) => (
      <div
        className="rounded-lg border p-4"
        style={{ backgroundColor: surfaceBg, borderColor: borderCol }}
      >
        <div
          className="mb-3 text-[11px] font-bold uppercase tracking-[0.07em]"
          style={{ color: textPrimary }}
        >
          {cardTitle}
        </div>
        {items.length === 0 ? (
          <p className="text-xs" style={{ color: textMuted }}>
            {emptyText}
          </p>
        ) : (
          <div className="space-y-2.5">
            {items.map((it, idx) => {
              const pct = sumVal > 0 ? Math.round((it.count / sumVal) * 100) : 0;
              const widthPct = maxVal > 0 ? Math.max(4, Math.round((it.count / maxVal) * 100)) : 0;
              return (
                <div key={it.label} className="space-y-1">
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <span className="truncate font-medium" style={{ color: textPrimary }}>
                      {it.label}
                    </span>
                    <span className="font-mono-tabular flex shrink-0 items-baseline gap-2">
                      <span className="text-[11px]" style={{ color: textMuted }}>
                        {pct}%
                      </span>
                      <span className="font-semibold" style={{ color: textPrimary }}>
                        {formatNumber(it.count)}
                      </span>
                    </span>
                  </div>
                  <div
                    className="h-1.5 w-full overflow-hidden rounded-full"
                    style={{ backgroundColor: barTrack }}
                  >
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${widthPct}%`,
                        backgroundColor: idx === 0 ? accent : barFill,
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );

    return (
      <div
        ref={ref}
        className="mx-auto w-full max-w-[820px] overflow-hidden rounded-xl border"
        style={{
          backgroundColor: sheetBg,
          borderColor: borderCol,
          color: textPrimary,
          boxShadow: isLight
            ? "0 20px 54px -12px rgba(0, 0, 0, 0.45), 0 4px 16px rgba(0, 0, 0, 0.25)"
            : "0 20px 54px -12px rgba(0, 0, 0, 0.72), 0 4px 16px rgba(0, 0, 0, 0.45)",
        }}
      >
        {/* Top Gold Tactical Rule */}
        <div className="h-[4px] w-full" style={{ backgroundColor: accent }} />

        {/* Official Institutional Header Banner */}
        <div
          className="px-6 py-5 sm:px-8 sm:py-6"
          style={{ backgroundColor: headerBg, borderBottom: `1px solid ${borderCol}` }}
        >
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-4">
              <div className="flex size-16 shrink-0 items-center justify-center rounded-lg bg-white/[0.04] p-1.5 ring-1 ring-white/10">
                <img
                  src="/assets/logo_gar.png"
                  alt="Brasão Oficial G.A.R"
                  className="size-full object-contain"
                />
              </div>
              <div className="min-w-0">
                <div className="font-mono-tabular text-[11px] font-semibold uppercase tracking-[0.14em] text-[#a8aebc]">
                  1º BPM · GRUPAMENTO DE APOIO RÁPIDO (G.A.R)
                </div>
                <h2 className="font-display mt-1 text-xl font-bold tracking-tight text-[#f8f9fa] sm:text-2xl text-balance">
                  {title}
                </h2>
                <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#b8becb]">
                  <span className="font-medium text-[#f4f4f6]">
                    {getCategoryLabel(report.categoria)}
                  </span>
                  <span className="opacity-40">·</span>
                  <span>{report.filtro_label || "Grupamento Completo"}</span>
                  <span className="opacity-40">·</span>
                  <span className="font-mono-tabular">Período: {report.periodo.label}</span>
                </div>
              </div>
            </div>

            <div className="shrink-0 text-left sm:text-right">
              <div
                className="font-mono-tabular text-[10px] font-bold uppercase tracking-[0.16em]"
                style={{ color: accent }}
              >
                Relatório Oficial
              </div>
              <div className="font-mono-tabular mt-1 text-xs text-[#a8aebc]">
                Emitido em {report.gerado_em_brt}
              </div>
            </div>
          </div>
        </div>

        {/* Sheet Body */}
        <div className="space-y-7 px-6 py-6 sm:px-8 sm:py-7">
          {/* 1. Executive KPI Cards */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              {
                label: "Apreensões ativas",
                value: formatNumber(totalApreensoes),
                sub:
                  totalAnuladas > 0
                    ? `${formatNumber(totalAnuladas)} anuladas no recorte`
                    : "Boletins válidos",
                highlight: true,
              },
              {
                label: "Pilotos atuantes",
                value: formatNumber(activePilots),
                sub:
                  totalPilots > 0
                    ? `de ${formatNumber(totalPilots)} no efetivo ativo`
                    : "Integrantes com registro",
                highlight: false,
              },
              {
                label: "Taxa de atividade",
                value:
                  report.kpis.taxa_atividade_pct !== undefined
                    ? formatPercent(report.kpis.taxa_atividade_pct)
                    : totalPilots > 0
                      ? formatPercent((activePilots / totalPilots) * 100)
                      : "—",
                sub: "Participação operacional",
                highlight: false,
              },
              {
                label: "Média por piloto",
                value:
                  report.kpis.media_por_piloto !== undefined
                    ? formatDecimal(report.kpis.media_por_piloto, 1)
                    : activePilots > 0
                      ? formatDecimal(totalApreensoes / activePilots, 1)
                      : "0,0",
                sub: "Boletins por integrante",
                highlight: false,
              },
            ].map((kpi) => (
              <div
                key={kpi.label}
                className="relative overflow-hidden rounded-lg border px-3.5 py-3"
                style={{ backgroundColor: surfaceBg, borderColor: borderCol }}
              >
                {kpi.highlight && (
                  <div
                    className="absolute inset-x-0 top-0 h-[2.5px]"
                    style={{ backgroundColor: accent }}
                  />
                )}
                <div
                  className="text-[10px] font-bold uppercase tracking-[0.06em]"
                  style={{ color: textMuted }}
                >
                  {kpi.label}
                </div>
                <div
                  className="font-mono-tabular mt-1.5 text-2xl font-bold leading-none"
                  style={{ color: textPrimary }}
                >
                  {kpi.value}
                </div>
                <div className="mt-1.5 text-[11px]" style={{ color: textMuted }}>
                  {kpi.sub}
                </div>
              </div>
            ))}
          </div>

          {/* 2. Timeline Chart */}
          {report.serie_temporal.length > 0 && (
            <div>
              {sectionTitle(
                "Evolução temporal no período",
                `Pico: ${formatNumber(maxSerie)} / ${report.periodo.tipo === "24h" ? "hora" : "dia"}`
              )}
              <div
                className="rounded-lg border px-4 pb-3 pt-4"
                style={{ backgroundColor: surfaceBg, borderColor: borderCol }}
              >
                <div className="flex h-32 items-end gap-1.5 pt-4">
                  {report.serie_temporal.map((point) => {
                    const isPeak = point.quantidade > 0 && point.quantidade === maxSerie;
                    const heightPct =
                      maxSerie > 0 && point.quantidade > 0
                        ? Math.max(14, Math.round((point.quantidade / maxSerie) * 100))
                        : 4;
                    return (
                      <div
                        key={point.iso}
                        className="flex h-full flex-1 flex-col items-center justify-end gap-1"
                        title={`${point.data}: ${point.quantidade}`}
                      >
                        {point.quantidade > 0 && report.serie_temporal.length <= 31 && (
                          <span
                            className="font-mono-tabular text-[10px] font-bold leading-none"
                            style={{ color: isPeak ? accent : textPrimary }}
                          >
                            {point.quantidade}
                          </span>
                        )}
                        <div
                          className="w-full max-w-[28px] rounded-t-[3px]"
                          style={{
                            height: `${heightPct}%`,
                            backgroundColor:
                              point.quantidade === 0 ? barTrack : isPeak ? accent : barFill,
                          }}
                        />
                      </div>
                    );
                  })}
                </div>
                <div
                  className="font-mono-tabular mt-2.5 flex items-center justify-between border-t pt-2 text-[10px]"
                  style={{ borderColor: borderCol, color: textMuted }}
                >
                  <span>{report.serie_temporal[0]?.data}</span>
                  {report.serie_temporal.length > 2 && (
                    <span>
                      {report.serie_temporal[Math.floor(report.serie_temporal.length / 2)]?.data}
                    </span>
                  )}
                  <span>{report.serie_temporal[report.serie_temporal.length - 1]?.data}</span>
                </div>
              </div>
            </div>
          )}

          {/* 3. Productivity Ranking */}
          {report.ranking.length > 0 && (
            <div>
              {sectionTitle(
                "Ranking de produtividade",
                `Top ${Math.min(report.ranking.length, 15)} integrantes`
              )}
              <div className="overflow-hidden rounded-lg border" style={{ borderColor: borderCol }}>
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr
                      className="border-b text-[10px] font-bold uppercase tracking-[0.06em]"
                      style={{
                        backgroundColor: surfaceBg,
                        borderColor: borderCol,
                        color: textMuted,
                      }}
                    >
                      <th className="w-12 px-3.5 py-2.5">Pos.</th>
                      <th className="px-3.5 py-2.5">Piloto (QRA)</th>
                      <th className="hidden px-3.5 py-2.5 sm:table-cell">Cargo interno</th>
                      <th className="hidden w-32 px-3.5 py-2.5 sm:table-cell">Participação</th>
                      <th className="px-3.5 py-2.5 text-right">Apreensões</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.ranking.slice(0, 15).map((item, idx) => {
                      const sharePct =
                        totalRankCount > 0
                          ? Math.round((item.total_apreensoes / totalRankCount) * 100)
                          : 0;
                      const barPct =
                        maxRank > 0
                          ? Math.max(8, Math.round((item.total_apreensoes / maxRank) * 100))
                          : 0;
                      const posColor =
                        item.posicao === 1
                          ? accent
                          : item.posicao === 2
                            ? textSecondary
                            : item.posicao === 3
                              ? isLight
                                ? "#945c36"
                                : "#be885e"
                              : textMuted;

                      return (
                        <tr
                          key={item.discord_id}
                          style={{
                            backgroundColor: idx % 2 === 1 ? zebraBg : "transparent",
                            borderTop: idx > 0 ? `1px solid ${borderCol}` : undefined,
                          }}
                        >
                          <td
                            className="font-mono-tabular px-3.5 py-2.5 font-bold"
                            style={{ color: posColor }}
                          >
                            {String(item.posicao).padStart(2, "0")}
                          </td>
                          <td className="px-3.5 py-2.5">
                            <div className="flex items-center gap-2.5">
                              <PilotAvatar
                                src={item.avatar_url}
                                name={item.apelido_oficial}
                                size="xs"
                                crossOrigin="anonymous"
                              />
                              <span
                                className="truncate font-semibold"
                                style={{ color: textPrimary }}
                              >
                                {item.apelido_oficial}
                              </span>
                            </div>
                          </td>
                          <td
                            className="hidden px-3.5 py-2.5 sm:table-cell"
                            style={{ color: textSecondary }}
                          >
                            {item.cargo_interno || "—"}
                          </td>
                          <td className="hidden px-3.5 py-2.5 sm:table-cell">
                            <div className="flex items-center gap-2">
                              <div
                                className="h-1.5 flex-1 overflow-hidden rounded-full"
                                style={{ backgroundColor: barTrack }}
                              >
                                <div
                                  className="h-full rounded-full"
                                  style={{
                                    width: `${barPct}%`,
                                    backgroundColor: item.posicao === 1 ? accent : barFill,
                                  }}
                                />
                              </div>
                              <span
                                className="font-mono-tabular w-8 text-right text-[11px]"
                                style={{ color: textMuted }}
                              >
                                {sharePct}%
                              </span>
                            </div>
                          </td>
                          <td
                            className="font-mono-tabular px-3.5 py-2.5 text-right font-bold"
                            style={{ color: textPrimary }}
                          >
                            {formatNumber(item.total_apreensoes)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 4. Analytical Breakdown — 2 balanced columns */}
          <div>
            {sectionTitle("Análise operacional", "Naturezas, veículos e apoios")}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-4">
                {renderBreakdownCard(
                  "Crimes / QRUs",
                  report.por_qru.slice(0, 8).map((q) => ({ label: q.nome, count: q.quantidade })),
                  maxQru,
                  sumQru,
                  "Sem ocorrências registradas."
                )}
                {sortedCargos.length > 0 &&
                  renderBreakdownCard(
                    "Participações por cargo interno",
                    sortedCargos.map((c) => ({ label: c.nome, count: c.quantidade })),
                    maxCargo,
                    sumCargo,
                    "Sem participações registradas."
                  )}
              </div>

              <div className="space-y-4">
                {renderBreakdownCard(
                  "Veículos mais apreendidos",
                  report.por_veiculo
                    .slice(0, 6)
                    .map((v) => ({ label: v.veiculo, count: v.quantidade })),
                  maxVehicle,
                  sumVehicle,
                  "Sem veículos registrados."
                )}
                {renderBreakdownCard(
                  "Grupamentos de apoio",
                  report.por_apoio
                    .slice(0, 6)
                    .map((a) => ({ label: a.nome, count: a.quantidade })),
                  maxApoio,
                  sumApoio,
                  "Sem apoios no período."
                )}
              </div>
            </div>
          </div>

          {/* 5. Seizures Log Table */}
          <div>
            {sectionTitle(
              "Relação oficial de boletins",
              `${formatNumber(report.apreensoes.length)} ${report.apreensoes.length === 1 ? "registro" : "registros"}`
            )}

            {report.apreensoes.length === 0 ? (
              <div
                className="rounded-lg border px-4 py-6 text-center text-xs"
                style={{
                  backgroundColor: surfaceBg,
                  borderColor: borderCol,
                  color: textMuted,
                }}
              >
                Nenhum boletim de apreensão encontrado para os filtros aplicados.
              </div>
            ) : (
              <div
                className="overflow-x-auto rounded-lg border"
                style={{ borderColor: borderCol }}
              >
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr
                      className="border-b text-[10px] font-bold uppercase tracking-[0.06em]"
                      style={{
                        backgroundColor: surfaceBg,
                        borderColor: borderCol,
                        color: textMuted,
                      }}
                    >
                      <th className="px-3 py-2.5">Código</th>
                      <th className="px-3 py-2.5">Data (BRT)</th>
                      <th className="px-3 py-2.5">Veículo</th>
                      <th className="px-3 py-2.5">Crime / QRU</th>
                      <th className="px-3 py-2.5">Equipe (G.A.R)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.apreensoes.slice(0, 40).map((ap, idx) => (
                      <tr
                        key={ap.id}
                        style={{
                          backgroundColor: idx % 2 === 1 ? zebraBg : "transparent",
                          borderTop: idx > 0 ? `1px solid ${borderCol}` : undefined,
                        }}
                      >
                        <td
                          className="font-mono-tabular whitespace-nowrap px-3 py-2.5 font-bold"
                          style={{ color: textPrimary }}
                        >
                          {ap.codigo}
                        </td>
                        <td
                          className="font-mono-tabular whitespace-nowrap px-3 py-2.5"
                          style={{ color: textSecondary }}
                        >
                          {ap.data_brt}
                        </td>
                        <td className="px-3 py-2.5 font-semibold" style={{ color: textPrimary }}>
                          {ap.veiculo}
                        </td>
                        <td className="px-3 py-2.5" style={{ color: textSecondary }}>
                          {ap.qrus.length > 0 ? ap.qrus.join(", ") : "—"}
                        </td>
                        <td className="px-3 py-2.5" style={{ color: textSecondary }}>
                          {ap.participantes.length > 0
                            ? ap.participantes.map((p) => p.apelido).join(", ")
                            : ap.registrado_por.apelido}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {report.apreensoes.length > 40 && (
                  <div
                    className="border-t px-3 py-2 text-center text-[11px]"
                    style={{
                      backgroundColor: surfaceBg,
                      borderColor: borderCol,
                      color: textMuted,
                    }}
                  >
                    Prévia exibindo os 40 boletins mais recentes — o PDF A4 inclui todos os{" "}
                    {formatNumber(report.apreensoes.length)} registros automaticamente paginados.
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 6. Institutional Authentication & Footer */}
          <div
            className="flex flex-col gap-4 border-t pt-6 sm:flex-row sm:items-end sm:justify-between"
            style={{ borderColor: borderCol }}
          >
            <div>
              <div className="mb-2 h-px w-52" style={{ backgroundColor: borderCol }} />
              <div className="text-xs font-semibold" style={{ color: textPrimary }}>
                Comando do Grupamento de Apoio Rápido
              </div>
              <div className="mt-0.5 text-[11px]" style={{ color: textMuted }}>
                1º BPM · Documento emitido eletronicamente pelo Painel Tático G.A.R
              </div>
            </div>
            <div className="font-mono-tabular text-[11px]" style={{ color: textMuted }}>
              {report.gerado_em_brt}
            </div>
          </div>
        </div>
      </div>
    );
  }
);
