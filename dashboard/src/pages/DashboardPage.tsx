import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  Award,
  Camera,
  ChevronRight,
  ShieldAlert,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api } from "../lib/api";
import { cn } from "../lib/cn";
import { getCrimeColor } from "../lib/crimeColor";
import { formatDecimal, formatNumber, formatPercent } from "../lib/format";
import { useMeta } from "../context/MetaContext";
import type {
  ApreensaoSummary,
  DashboardResponse,
  PeriodFilterValue,
  TopPilotoItem,
} from "../types/api";
import { PeriodFilter } from "../components/ui/PeriodFilter";
import { SyncButton } from "../components/ui/SyncButton";
import { PilotAvatar } from "../components/ui/PilotAvatar";
import { Badge } from "../components/ui/Badge";
import { BulletinCodeBadge } from "../components/ui/BulletinCodeBadge";
import { HorizontalBarList } from "../components/ui/HorizontalBarList";
import {
  getActivityToneColor,
  HorizontalTickMeter,
  MonochromeSegmentedBar,
  RadialTickGauge,
} from "../components/ui/TelemetryGauges";
import { EmptyState } from "../components/ui/EmptyState";
import { Skeleton } from "../components/ui/Skeleton";
import { ApreensaoDetailModal } from "../components/apreensoes/ApreensaoDetailModal";

type BreakdownTab = "qru" | "veiculo" | "apoio";

export function DashboardPage() {
  const navigate = useNavigate();
  const { syncVersion } = useMeta();

  const [period, setPeriod] = useState<PeriodFilterValue>({ periodo: "7d" });
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [breakdownTab, setBreakdownTab] = useState<BreakdownTab>("qru");
  const [breakdownHoverIdx, setBreakdownHoverIdx] = useState<number | null>(null);
  const [selectedApreensao, setSelectedApreensao] = useState<ApreensaoSummary | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    api
      .getDashboard(period)
      .then((res) => {
        if (!active) return;
        setData(res);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Erro ao carregar dados do painel.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [period, syncVersion]);

  const sortedCargos = useMemo(() => {
    if (!data) return [];
    return [...data.por_cargo].sort((a, b) => b.ordem - a.ordem);
  }, [data]);

  const breakdownItems = useMemo(() => {
    if (!data) return [];
    if (breakdownTab === "qru") {
      return data.por_qru.map((q) => ({
        label: q.nome,
        count: q.quantidade,
        color: getCrimeColor(q.nome),
      }));
    }
    if (breakdownTab === "veiculo") {
      return data.por_veiculo.map((v) => ({ label: v.veiculo, count: v.quantidade }));
    }
    return data.por_apoio.map((a) => ({ label: a.nome, count: a.quantidade }));
  }, [data, breakdownTab]);

  const breakdownEmptyMessage =
    breakdownTab === "qru"
      ? "Nenhum QRU registrado no período."
      : breakdownTab === "veiculo"
        ? "Nenhum veículo registrado no período."
        : "Sem apoios de outros grupamentos no período.";

  const topPilots = data?.top_pilotos.slice(0, 10) ?? [];
  const inactiveInPeriod = data
    ? Math.max(0, data.kpis.total_pilotos_ativos - data.kpis.pilotos_com_apreensao)
    : 0;

  function getMedalColor(pos: number): string | undefined {
    if (pos === 1) return "var(--medal-gold)";
    if (pos === 2) return "var(--medal-silver)";
    if (pos === 3) return "var(--medal-bronze)";
    return undefined;
  }

  return (
    <div className="space-y-6">
      {/* Page Title & Controls — flush on canvas, ZERO topbar seam (Ref 1 & Ref 2) */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-xl font-semibold tracking-tight text-[var(--text-primary)]">
            Visão geral
          </h1>
          <p className="mt-0.5 text-xs text-[var(--text-tertiary)]">
            Indicadores operacionais e produtividade · {data?.periodo.label || "G.A.R 1º BPM"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <PeriodFilter value={period} onChange={setPeriod} />
          <SyncButton compact className="hidden lg:inline-flex" />
        </div>
      </div>

      {/* Error State */}
      {error && (
        <div
          className="flex flex-col items-start justify-between gap-3 rounded-xl border p-4 sm:flex-row sm:items-center"
          style={{
            backgroundColor: "var(--status-danger-bg)",
            borderColor: "var(--status-danger-border)",
            color: "var(--status-danger-text)",
          }}
        >
          <div className="text-xs sm:text-sm">{error}</div>
          <button
            type="button"
            onClick={() => setPeriod({ ...period })}
            className="pressable rounded-md border border-current px-3 py-1.5 text-xs font-medium"
          >
            Tentar novamente
          </button>
        </div>
      )}

      {/* Main Ref 2 Asymmetric Operational Grid (Fluid Main + Crisp 360-390px Telemetry Rail) */}
      <section className="grid grid-cols-1 border-t border-[var(--border-subtle)] xl:grid-cols-[minmax(0,1fr)_360px] xl:divide-x xl:divide-[var(--border-subtle)] 2xl:grid-cols-[minmax(0,1fr)_390px]">
        {/* LEFT COLUMN: Hairline KPIs + Smoky Monochrome Area Chart + Underline Tab Breakdowns */}
        <div className="flex flex-col xl:pr-7">
          {/* 4-Column Hairline KPI Strip */}
          <div className="grid grid-cols-2 border-b border-[var(--border-subtle)] sm:grid-cols-4 sm:divide-x sm:divide-[var(--border-subtle)]">
            {loading || !data ? (
              Array.from({ length: 4 }).map((_, i) => (
                <div
                  key={i}
                  className={cn(
                    "py-5 pr-4",
                    i > 0 && "sm:pl-5",
                    i < 2 && "border-b border-[var(--border-subtle)] sm:border-b-0"
                  )}
                >
                  <Skeleton className="h-3 w-20" />
                  <Skeleton className="mt-2.5 h-7 w-14" />
                  <Skeleton className="mt-2 h-3 w-24" />
                </div>
              ))
            ) : (
              <>
                <div className="border-b border-r border-[var(--border-subtle)] py-5 pr-4 sm:border-b-0 sm:border-r-0">
                  <div className="text-xs font-medium text-[var(--text-tertiary)]">
                    Efetivo ativo
                  </div>
                  <div className="font-mono-tabular mt-1.5 text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
                    {formatNumber(data.kpis.total_pilotos_ativos)}
                  </div>
                  <div className="mt-1 truncate text-[11px] text-[var(--text-tertiary)]">
                    {data.kpis.total_pilotos_inativos > 0
                      ? `${formatNumber(data.kpis.total_pilotos_inativos)} inativos no histórico`
                      : "Quadro operacional"}
                  </div>
                </div>

                <div className="border-b border-[var(--border-subtle)] py-5 pl-4 sm:border-b-0 sm:px-5">
                  <div className="text-xs font-medium text-[var(--text-tertiary)]">
                    Apreensões
                  </div>
                  <div className="font-mono-tabular mt-1.5 text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
                    {formatNumber(data.kpis.total_apreensoes)}
                  </div>
                  <div className="mt-1 truncate text-[11px] text-[var(--text-tertiary)]">
                    {data.kpis.total_apreensoes_anuladas > 0
                      ? `${formatNumber(data.kpis.total_apreensoes_anuladas)} anuladas`
                      : data.periodo.label}
                  </div>
                </div>

                <div className="border-r border-[var(--border-subtle)] py-5 pr-4 sm:border-r-0 sm:px-5">
                  <div className="text-xs font-medium text-[var(--text-tertiary)]">
                    Média por piloto
                  </div>
                  <div className="font-mono-tabular mt-1.5 text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
                    {formatDecimal(data.kpis.media_por_piloto, 1)}
                  </div>
                  <div className="mt-1 truncate text-[11px] text-[var(--text-tertiary)]">
                    por integrante ativo
                  </div>
                </div>

                <div className="py-5 pl-4 sm:pl-5">
                  <div className="text-xs font-medium text-[var(--text-tertiary)]">
                    Hoje / Semana
                  </div>
                  <div className="font-mono-tabular mt-1.5 text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
                    {formatNumber(data.kpis.apreensoes_hoje)}
                    <span className="mx-1 text-base font-normal text-[var(--text-tertiary)]">/</span>
                    {formatNumber(data.kpis.apreensoes_semana)}
                  </div>
                  <div className="mt-1 truncate text-[11px] text-[var(--text-tertiary)]">
                    boletins (BRT)
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Primary Monochrome Time Evolution Chart (Ref 1 & Ref 2 style) */}
          <div className="border-b border-[var(--border-subtle)] py-6">
            <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
              <div>
                <div className="text-xs font-medium text-[var(--text-tertiary)]">
                  Evolução de apreensões
                </div>
                <div className="mt-1 flex items-baseline gap-2.5">
                  <span className="font-mono-tabular text-2xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-[28px]">
                    {loading || !data ? "—" : formatNumber(data.kpis.total_apreensoes)}
                  </span>
                  <span className="text-xs text-[var(--text-tertiary)]">
                    boletins ativos · {data?.periodo.label || "Período"}
                  </span>
                </div>
              </div>

              {data && (
                <div className="inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
                  <span
                    className="inline-block size-1.5 rounded-full"
                    style={{ backgroundColor: "var(--status-active-text)" }}
                  />
                  <span className="font-mono-tabular font-medium text-[var(--text-primary)]">
                    {formatNumber(data.kpis.pilotos_com_apreensao)}
                  </span>
                  <span className="text-[var(--text-tertiary)]">pilotos atuantes</span>
                </div>
              )}
            </div>

            <div className="h-[248px] w-full">
              {loading || !data ? (
                <Skeleton className="h-full w-full rounded-xl" />
              ) : data.serie_temporal.length === 0 ? (
                <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-[var(--border-subtle)] text-xs text-[var(--text-tertiary)]">
                  Sem movimentações registradas neste intervalo.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={data.serie_temporal}
                    margin={{ top: 8, right: 8, left: -22, bottom: 0 }}
                  >
                    <defs>
                      <linearGradient id="garSmokeFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="var(--chart-stroke)" stopOpacity={0.18} />
                        <stop offset="85%" stopColor="var(--chart-stroke)" stopOpacity={0.02} />
                        <stop offset="100%" stopColor="var(--chart-stroke)" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid
                      stroke="var(--chart-grid)"
                      strokeDasharray="3 4"
                      vertical={false}
                    />
                    <XAxis
                      dataKey="data"
                      tick={{ fill: "var(--chart-axis)", fontSize: 11, fontFamily: "JetBrains Mono" }}
                      tickLine={false}
                      axisLine={false}
                      dy={8}
                      minTickGap={26}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fill: "var(--chart-axis)", fontSize: 11, fontFamily: "JetBrains Mono" }}
                      tickLine={false}
                      axisLine={false}
                    />
                    <Tooltip
                      cursor={{ stroke: "var(--border-strong)", strokeWidth: 1 }}
                      content={({ active, payload, label }) => {
                        if (!active || !payload || !payload.length) return null;
                        const val = Number(payload[0].value ?? 0);
                        return (
                          <div
                            className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-popover)] px-3 py-2 text-xs"
                            style={{ boxShadow: "var(--shadow-popover)" }}
                          >
                            <div className="font-mono-tabular text-[11px] text-[var(--text-tertiary)]">
                              {label}
                            </div>
                            <div className="mt-1 flex items-center gap-2">
                              <span
                                className="inline-block size-2 rounded-full"
                                style={{ backgroundColor: "var(--chart-stroke)" }}
                              />
                              <span className="text-[var(--text-secondary)]">Apreensões</span>
                              <span className="font-mono-tabular font-semibold text-[var(--text-primary)]">
                                {formatNumber(val)}
                              </span>
                            </div>
                          </div>
                        );
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="quantidade"
                      stroke="var(--chart-stroke)"
                      strokeWidth={1.75}
                      fill="url(#garSmokeFill)"
                      activeDot={{
                        r: 4,
                        fill: "var(--chart-stroke)",
                        stroke: "var(--bg-canvas)",
                        strokeWidth: 2,
                      }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          {/* Ref 1 Underline-Tabbed Breakdown + Ref 2 Monochrome Segmented Bar */}
          <div className="pt-6">
            <div className="flex flex-col gap-3 border-b border-[var(--border-subtle)] sm:flex-row sm:items-center sm:justify-between">
              <h2 className="pb-2 text-sm font-medium text-[var(--text-primary)] sm:pb-3">
                Análise operacional
              </h2>

              <div role="tablist" aria-label="Dimensão analítica" className="-mb-px flex items-center gap-5">
                {(
                  [
                    { id: "qru", label: "Crimes (QRU)" },
                    { id: "veiculo", label: "Veículos" },
                    { id: "apoio", label: "Apoios" },
                  ] as const
                ).map((tab) => {
                  const isActive = breakdownTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => {
                        setBreakdownTab(tab.id);
                        setBreakdownHoverIdx(null);
                      }}
                      className={cn(
                        "relative pb-3 text-xs font-medium transition-colors duration-150",
                        isActive
                          ? "text-[var(--text-primary)]"
                          : "text-[var(--text-tertiary)] hover:text-[var(--text-secondary)]"
                      )}
                    >
                      {tab.label}
                      {isActive && (
                        <span className="absolute inset-x-0 bottom-0 h-[1.5px] bg-[var(--text-primary)]" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pt-5">
              {loading || !data ? (
                <div className="space-y-3">
                  <Skeleton className="h-2.5 w-full rounded" />
                  <Skeleton className="h-6 w-full" />
                  <Skeleton className="h-6 w-full" />
                  <Skeleton className="h-6 w-full" />
                </div>
              ) : (
                <div className="space-y-5">
                  <MonochromeSegmentedBar
                    items={breakdownItems}
                    maxSegments={6}
                    activeIndex={breakdownHoverIdx}
                    onHoverIndex={setBreakdownHoverIdx}
                  />
                  <HorizontalBarList
                    items={breakdownItems}
                    maxItems={6}
                    colorized
                    activeIndex={breakdownHoverIdx}
                    onHoverIndex={setBreakdownHoverIdx}
                    emptyMessage={breakdownEmptyMessage}
                  />
                </div>
              )}
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: Ref 2 Radial Tick Gauge + Horizontal Tick Meter + Operational Ledger */}
        <aside className="mt-6 flex flex-col border-t border-[var(--border-subtle)] pt-6 xl:mt-0 xl:border-t-0 xl:pl-7 xl:pt-5">
          {/* 1. Radial Tick Gauge — Taxa de Atividade */}
          <div className="border-b border-[var(--border-subtle)] pb-6">
            {loading || !data ? (
              <div className="flex flex-col items-center gap-3 py-4">
                <Skeleton className="size-44 rounded-full" />
                <Skeleton className="h-9 w-full rounded-lg" />
              </div>
            ) : (
              <>
                <RadialTickGauge
                  percent={data.kpis.taxa_atividade_pct}
                  valueLabel={formatPercent(data.kpis.taxa_atividade_pct)}
                  title="Taxa de atividade"
                  subtitle={`${formatNumber(data.kpis.pilotos_com_apreensao)} de ${formatNumber(data.kpis.total_pilotos_ativos)} ativos`}
                  icon={<Activity className="size-3.5" strokeWidth={1.75} />}
                />

                <div className="mt-1 flex items-center justify-center gap-5 text-[11px] text-[var(--text-secondary)]">
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className="inline-block size-1.5 rounded-full"
                      style={{
                        backgroundColor: getActivityToneColor(data.kpis.taxa_atividade_pct).stroke,
                      }}
                    />
                    Atuantes{" "}
                    <span className="font-mono-tabular text-[var(--text-primary)]">
                      {formatNumber(data.kpis.pilotos_com_apreensao)}
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className="inline-block size-1.5 rounded-full"
                      style={{ backgroundColor: "var(--gauge-track)" }}
                    />
                    Sem registro{" "}
                    <span className="font-mono-tabular text-[var(--text-tertiary)]">
                      {formatNumber(inactiveInPeriod)}
                    </span>
                  </span>
                </div>

                <Link
                  to="/pilotos"
                  className="pressable mt-4 flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-muted)] text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-default)] hover:bg-[var(--bg-hover)]"
                >
                  <span>Ver efetivo</span>
                  <ArrowRight className="size-3.5 text-[var(--text-tertiary)]" />
                </Link>
              </>
            )}
          </div>

          {/* 2. Horizontal Tick Meter — Efetivo por Cargo Interno */}
          <div className="border-b border-[var(--border-subtle)] py-6">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-xs font-medium text-[var(--text-tertiary)]">
                Efetivo por cargo interno
              </span>
              <span className="font-mono-tabular text-[11px] text-[var(--text-tertiary)]">
                {sortedCargos.length} {sortedCargos.length === 1 ? "cargo" : "cargos"}
              </span>
            </div>

            {loading || !data ? (
              <div className="mt-3 space-y-3">
                <Skeleton className="h-6 w-16" />
                <Skeleton className="h-6 w-full" />
                <Skeleton className="h-4 w-full" />
              </div>
            ) : (
              <>
                <div className="font-mono-tabular mt-1 text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
                  {formatNumber(data.kpis.total_pilotos_ativos)}
                </div>

                <HorizontalTickMeter
                  segments={sortedCargos.map((c) => ({ label: c.nome, value: c.quantidade }))}
                  className="mt-3.5"
                />
              </>
            )}
          </div>

          {/* 3. Ref 2 Key-Value Operational Ledger */}
          <div className="pt-5">
            <div className="mb-3 text-xs font-medium text-[var(--text-tertiary)]">
              Resumo da unidade
            </div>

            {loading || !data ? (
              <div className="space-y-2.5">
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-full" />
              </div>
            ) : (
              <dl className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-[var(--text-tertiary)]">Janela</dt>
                  <dd className="font-mono-tabular text-[var(--text-primary)]">
                    {data.periodo.label}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-[var(--text-tertiary)]">Boletins anulados</dt>
                  <dd className="font-mono-tabular text-[var(--text-primary)]">
                    {formatNumber(data.kpis.total_apreensoes_anuladas)}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-[var(--text-tertiary)]">Principal QRU</dt>
                  <dd className="max-w-[160px] truncate font-medium text-[var(--text-primary)]">
                    {data.por_qru[0]?.nome || "—"}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-[var(--text-tertiary)]">Principal apoio</dt>
                  <dd className="max-w-[160px] truncate font-medium text-[var(--text-primary)]">
                    {data.por_apoio[0]?.nome || "Nenhum"}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3 pt-1">
                  <dt className="text-[var(--text-tertiary)]">Status</dt>
                  <dd>
                    <Badge variant="active">Operacional</Badge>
                  </dd>
                </div>
              </dl>
            )}
          </div>
        </aside>
      </section>

      {/* Lower Editorial Grid: Ranking Highlights + Recent Seizures */}
      <section className="grid grid-cols-1 gap-6 border-t border-[var(--border-subtle)] pt-6 xl:grid-cols-12">
        {/* Top Pilots Ranking (Zero nested cards — pure hairline list) */}
        <div className="overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] xl:col-span-5">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-5 py-3.5">
            <div>
              <h2 className="text-sm font-medium text-[var(--text-primary)]">
                Destaques do período
              </h2>
              <p className="mt-0.5 text-[11px] text-[var(--text-tertiary)]">
                Ranking de produtividade · clique para abrir a ficha
              </p>
            </div>
            <Link
              to="/pilotos"
              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--text-tertiary)] transition-colors hover:text-[var(--text-primary)]"
            >
              <span>Efetivo</span>
              <ArrowUpRight className="size-3.5" />
            </Link>
          </div>

          {loading || !data ? (
            <div className="space-y-3 p-5">
              <Skeleton className="h-11 w-full" />
              <Skeleton className="h-11 w-full" />
              <Skeleton className="h-11 w-full" />
              <Skeleton className="h-11 w-full" />
            </div>
          ) : topPilots.length === 0 ? (
            <div className="p-5">
              <EmptyState
                icon={<Award className="size-4" />}
                title="Sem ranking neste período"
                description="Nenhuma apreensão vinculada a pilotos foi encontrada para o recorte selecionado."
                action={
                  period.periodo !== "all" ? (
                    <button
                      type="button"
                      onClick={() => setPeriod({ periodo: "all" })}
                      className="pressable h-8 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-muted)] px-3 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                    >
                      Ver todo o histórico
                    </button>
                  ) : undefined
                }
              />
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-subtle)]">
              {topPilots.map((pilot: TopPilotoItem) => {
                const medalColor = getMedalColor(pilot.posicao);
                const isTop3 = pilot.posicao <= 3;

                return (
                  <button
                    key={pilot.discord_id}
                    type="button"
                    onClick={() => navigate(`/pilotos/${pilot.discord_id}`)}
                    className="group flex w-full items-center justify-between gap-3 px-5 py-3 text-left transition-colors duration-100 hover:bg-[var(--bg-hover)]"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className="font-mono-tabular w-6 shrink-0 text-xs font-semibold"
                        style={{ color: medalColor || "var(--text-tertiary)" }}
                      >
                        #{String(pilot.posicao).padStart(2, "0")}
                      </span>
                      <PilotAvatar
                        src={pilot.avatar_url}
                        name={pilot.apelido_oficial}
                        size={isTop3 ? "sm" : "xs"}
                      />
                      <div className="min-w-0">
                        <div className="truncate text-[13px] font-medium text-[var(--text-primary)]">
                          {pilot.apelido_oficial}
                        </div>
                        <div className="truncate text-[11px] text-[var(--text-tertiary)]">
                          {[pilot.cargo_interno, pilot.patente].filter(Boolean).join(" · ") ||
                            "Integrante"}
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2.5">
                      <span className="font-mono-tabular text-sm font-semibold text-[var(--text-primary)]">
                        {formatNumber(pilot.total_apreensoes)}
                      </span>
                      <ChevronRight className="size-3.5 text-[var(--text-tertiary)] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-[var(--text-primary)]" />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Recent Seizures (Pure hairline list) */}
        <div className="overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] xl:col-span-7">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-5 py-3.5">
            <div>
              <h2 className="text-sm font-medium text-[var(--text-primary)]">
                Últimas apreensões
              </h2>
              <p className="mt-0.5 text-[11px] text-[var(--text-tertiary)]">
                Clique em qualquer boletim para inspecionar foto, equipe e detalhes
              </p>
            </div>
            <Link
              to="/apreensoes"
              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--text-tertiary)] transition-colors hover:text-[var(--text-primary)]"
            >
              <span>Ver todos</span>
              <ArrowUpRight className="size-3.5" />
            </Link>
          </div>

          {loading || !data ? (
            <div className="space-y-3 p-5">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          ) : data.recentes.length === 0 ? (
            <div className="p-5">
              <EmptyState
                icon={<ShieldAlert className="size-4" />}
                title="Nenhuma apreensão recente"
                description="Quando novos boletins forem registrados no Discord da G.A.R, eles aparecerão aqui automaticamente."
              />
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-subtle)]">
              {data.recentes.map((ap) => (
                <button
                  key={ap.id}
                  type="button"
                  onClick={() => setSelectedApreensao(ap)}
                  className={cn(
                    "group flex w-full flex-col gap-1.5 px-5 py-3 text-left transition-colors duration-100 hover:bg-[var(--bg-hover)] sm:flex-row sm:items-center sm:justify-between sm:gap-3",
                    ap.status === "anulada" && "opacity-65"
                  )}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <BulletinCodeBadge
                      codigo={ap.codigo}
                      qrus={ap.qrus}
                      status={ap.status}
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-[13px] font-medium text-[var(--text-primary)]">
                          {ap.veiculo}
                        </span>
                        {ap.status === "anulada" && <Badge variant="danger">Anulada</Badge>}
                        {ap.tem_foto && (
                          <Camera
                            className="size-3 shrink-0 text-[var(--text-tertiary)]"
                            aria-label="Possui foto"
                          />
                        )}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--text-tertiary)]">
                        {ap.qrus.length > 0 && (
                          <span className="truncate">{ap.qrus.slice(0, 2).join(", ")}</span>
                        )}
                        {ap.qrus.length > 0 && ap.participantes.length > 0 && <span>·</span>}
                        {ap.participantes.length > 0 && (
                          <span className="truncate">
                            {ap.participantes
                              .slice(0, 2)
                              .map((p) => p.apelido)
                              .join(", ")}
                            {ap.participantes.length > 2
                              ? ` +${ap.participantes.length - 2}`
                              : ""}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center justify-between gap-2.5 sm:justify-end">
                    <span className="font-mono-tabular text-[11px] text-[var(--text-tertiary)]">
                      {ap.data_brt}
                    </span>
                    <ChevronRight className="size-3.5 text-[var(--text-tertiary)] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-[var(--text-primary)]" />
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      <ApreensaoDetailModal
        apreensao={selectedApreensao}
        onClose={() => setSelectedApreensao(null)}
      />
    </div>
  );
}
