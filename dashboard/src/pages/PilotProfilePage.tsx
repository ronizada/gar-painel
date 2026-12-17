import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  Camera,
  ChevronRight,
  Clock,
  ShieldAlert,
  TrendingUp,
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
import { formatDaysInUnit, formatNumber, getOrigemLabel } from "../lib/format";
import { useMeta } from "../context/MetaContext";
import type { ApreensaoSummary, PilotDetailResponse } from "../types/api";
import { PilotAvatar } from "../components/ui/PilotAvatar";
import { Badge } from "../components/ui/Badge";
import { BulletinCodeBadge } from "../components/ui/BulletinCodeBadge";
import { MetricStrip, MetricStripSkeleton } from "../components/ui/KpiCard";
import { SyncButton } from "../components/ui/SyncButton";
import { HorizontalBarList } from "../components/ui/HorizontalBarList";
import { SearchInput } from "../components/ui/SearchInput";
import { EmptyState } from "../components/ui/EmptyState";
import { Skeleton } from "../components/ui/Skeleton";
import { ApreensaoDetailModal } from "../components/apreensoes/ApreensaoDetailModal";

export function PilotProfilePage() {
  const { discordId } = useParams<{ discordId: string }>();
  const { syncVersion, setBreadcrumbDetail } = useMeta();

  const [detail, setDetail] = useState<PilotDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [boletimQuery, setBoletimQuery] = useState("");
  const [selectedApreensao, setSelectedApreensao] = useState<ApreensaoSummary | null>(null);

  useEffect(() => {
    if (!discordId) return;
    let active = true;
    setLoading(true);
    setError(null);

    api
      .getPilotoDetail(discordId)
      .then((res) => {
        if (!active) return;
        setDetail(res);
        setBreadcrumbDetail(res.piloto.apelido_oficial);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Não foi possível carregar a ficha do piloto.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [discordId, syncVersion, setBreadcrumbDetail]);

  const filteredBoletins = useMemo(() => {
    if (!detail) return [];
    const q = boletimQuery.trim().toLowerCase();
    if (!q) return detail.apreensoes;
    return detail.apreensoes.filter((ap) => {
      return (
        ap.codigo.toLowerCase().includes(q) ||
        ap.veiculo.toLowerCase().includes(q) ||
        ap.data_brt.toLowerCase().includes(q) ||
        ap.qrus.some((item) => item.toLowerCase().includes(q)) ||
        ap.apoios.some((item) => item.toLowerCase().includes(q)) ||
        ap.participantes.some((p) => p.apelido.toLowerCase().includes(q))
      );
    });
  }, [detail, boletimQuery]);

  return (
    <div className="space-y-6">
      {/* Top Breadcrumb Navigation Row — flush on canvas */}
      <div className="flex items-center justify-between gap-3">
        <nav aria-label="Navegação da ficha" className="flex min-w-0 items-center gap-2 text-xs">
          <Link
            to="/pilotos"
            className="inline-flex items-center gap-1.5 text-[var(--text-tertiary)] transition-colors duration-150 hover:text-[var(--text-primary)]"
          >
            <ArrowLeft className="size-3.5" />
            <span>Pilotos</span>
          </Link>
          <span aria-hidden="true" className="text-[var(--text-tertiary)]/50">
            /
          </span>
          <span className="truncate font-medium text-[var(--text-primary)]">
            {detail ? detail.piloto.apelido_oficial : "Ficha do piloto"}
          </span>
        </nav>

        <SyncButton compact className="hidden lg:inline-flex" />
      </div>

      {error && (
        <EmptyState
          icon={<ShieldAlert className="size-4" />}
          title="Erro ao abrir ficha do piloto"
          description={error}
          action={
            <Link
              to="/pilotos"
              className="pressable inline-flex h-8 items-center rounded-lg bg-[var(--btn-primary-bg)] px-3.5 text-xs font-medium text-[var(--btn-primary-text)]"
            >
              Retornar ao efetivo
            </Link>
          }
        />
      )}

      {/* Header Dossier Card */}
      {loading ? (
        <div className="space-y-6">
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
              <Skeleton className="size-14 rounded-full" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-6 w-60" />
                <Skeleton className="h-3.5 w-44" />
                <Skeleton className="h-5 w-72" />
              </div>
            </div>
          </div>
          <MetricStripSkeleton columns={4} />
        </div>
      ) : detail ? (
        <>
          <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6">
            <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                <PilotAvatar
                  src={detail.piloto.avatar_url}
                  name={detail.piloto.apelido_oficial}
                  size="xl"
                />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="font-display text-xl font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl">
                      {detail.piloto.apelido_oficial}
                    </h1>
                    <Badge variant={detail.piloto.ativo ? "active" : "danger"}>
                      {detail.piloto.ativo ? "Ativo" : "Inativo"}
                    </Badge>
                  </div>

                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--text-secondary)]">
                    {detail.piloto.nome_rp && <span>QRA: {detail.piloto.nome_rp}</span>}
                    {detail.piloto.passaporte_id && (
                      <span className="font-mono-tabular">
                        Passaporte #{detail.piloto.passaporte_id}
                      </span>
                    )}
                    {detail.piloto.discord_username && (
                      <span className="font-mono-tabular text-[var(--text-tertiary)]">
                        @{detail.piloto.discord_username}
                      </span>
                    )}
                    {detail.piloto.apelido_discord &&
                      detail.piloto.apelido_discord !== detail.piloto.apelido_oficial && (
                        <span className="text-[var(--text-tertiary)]">
                          Discord: {detail.piloto.apelido_discord}
                        </span>
                      )}
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    {detail.piloto.patente && (
                      <Badge variant="default">
                        {detail.piloto.patente.nome} ({detail.piloto.patente.sigla})
                      </Badge>
                    )}
                    {detail.piloto.cargo_interno && (
                      <Badge variant="outline">{detail.piloto.cargo_interno.nome}</Badge>
                    )}
                    <Badge variant="mono">
                      <Clock className="mr-1 size-3" />
                      {formatDaysInUnit(detail.piloto.dias_no_grupamento)}
                    </Badge>
                    {detail.piloto.criado_em_brt && (
                      <span className="font-mono-tabular pl-1 text-[11px] text-[var(--text-tertiary)]">
                        Desde {detail.piloto.criado_em_brt}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Clean Hairline-Separated Ranking Metric (NO boxed card inside card!) */}
              <div className="flex shrink-0 items-center justify-between gap-4 border-t border-[var(--border-subtle)] pt-4 lg:flex-col lg:items-end lg:border-l lg:border-t-0 lg:pl-7 lg:pt-0">
                <span className="text-xs font-medium text-[var(--text-tertiary)]">
                  Posição no ranking
                </span>
                <div className="font-mono-tabular text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
                  {detail.ranking_posicao !== null
                    ? `#${String(detail.ranking_posicao).padStart(2, "0")}`
                    : "—"}
                  {detail.ranking_total > 0 && (
                    <span className="ml-1.5 text-xs font-normal text-[var(--text-tertiary)]">
                      / {formatNumber(detail.ranking_total)}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </section>

          {/* Unified 4-Column Hairline KPI Strip */}
          <MetricStrip
            columns={4}
            items={[
              {
                label: "Hoje",
                value: formatNumber(detail.piloto.stats.hoje),
                sublabel: "Boletins nas últimas 24h",
                icon: <Clock className="size-3.5" strokeWidth={1.75} />,
              },
              {
                label: "Esta semana",
                value: formatNumber(detail.piloto.stats.semana),
                sublabel: "Janela semanal (Dom–Sáb BRT)",
                icon: <Calendar className="size-3.5" strokeWidth={1.75} />,
              },
              {
                label: "Últimos 30 dias",
                value: formatNumber(detail.piloto.stats.mes_30d),
                sublabel: "Produtividade mensal recente",
                icon: <TrendingUp className="size-3.5" strokeWidth={1.75} />,
              },
              {
                label: "Total geral",
                value: formatNumber(detail.piloto.stats.total),
                sublabel: "Histórico consolidado",
                icon: <ShieldAlert className="size-3.5" strokeWidth={1.75} />,
              },
            ]}
          />

          {/* Individual Charts Row */}
          <section className="grid grid-cols-1 gap-6 xl:grid-cols-12">
            {/* 30d Monochrome Smoky AreaChart */}
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 xl:col-span-8">
              <div className="mb-4 flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-medium text-[var(--text-primary)]">
                    Evolução nos últimos 30 dias
                  </h2>
                  <p className="mt-0.5 text-[11px] text-[var(--text-tertiary)]">
                    Participações em apreensões ativas por dia
                  </p>
                </div>
                <Badge variant="mono">{formatNumber(detail.piloto.stats.mes_30d)} nos 30d</Badge>
              </div>
              <div className="h-56 w-full">
                {detail.serie_30d.length === 0 ? (
                  <div className="flex h-full items-center justify-center rounded-lg border border-dashed border-[var(--border-subtle)] text-xs text-[var(--text-tertiary)]">
                    Sem apreensões nos últimos 30 dias.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart
                      data={detail.serie_30d}
                      margin={{ top: 8, right: 8, left: -22, bottom: 0 }}
                    >
                      <defs>
                        <linearGradient id="pilotSmokeFill" x1="0" y1="0" x2="0" y2="1">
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
                        minTickGap={24}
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
                                <span className="text-[var(--text-secondary)]">Boletins</span>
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
                        fill="url(#pilotSmokeFill)"
                        activeDot={{
                          r: 4,
                          fill: "var(--chart-stroke)",
                          stroke: "var(--bg-surface)",
                          strokeWidth: 2,
                        }}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            {/* Unified Hairline Breakdown Panel: QRUs + Veículos */}
            <div className="divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] xl:col-span-4">
              <div className="p-5">
                <h3 className="mb-3.5 text-sm font-medium text-[var(--text-primary)]">
                  Principais QRUs
                </h3>
                <HorizontalBarList
                  items={detail.top_qrus.map((q) => ({
                    label: q.nome,
                    count: q.quantidade,
                    color: getCrimeColor(q.nome),
                  }))}
                  maxItems={5}
                  colorized
                  emptyMessage="Sem QRUs registrados."
                />
              </div>

              <div className="p-5">
                <h3 className="mb-3.5 text-sm font-medium text-[var(--text-primary)]">
                  Veículos mais apreendidos
                </h3>
                <HorizontalBarList
                  items={detail.top_veiculos.map((v) => ({
                    label: v.veiculo,
                    count: v.quantidade,
                  }))}
                  maxItems={5}
                  emptyMessage="Sem veículos registrados."
                />
              </div>
            </div>
          </section>

          {/* Bottom Grid: Pilot Boletins + Editorial Cargo Timeline */}
          <section className="grid grid-cols-1 gap-6 xl:grid-cols-12">
            {/* Searchable Pilot Boletins — pure hairline rows directly in panel */}
            <div className="overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] xl:col-span-8">
              <div className="flex flex-col gap-3 border-b border-[var(--border-subtle)] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="text-sm font-medium text-[var(--text-primary)]">
                    Boletins do piloto
                  </h3>
                  <p className="mt-0.5 text-[11px] text-[var(--text-tertiary)]">
                    {formatNumber(filteredBoletins.length)} de{" "}
                    {formatNumber(detail.apreensoes.length)} ocorrências vinculadas
                  </p>
                </div>
                <SearchInput
                  value={boletimQuery}
                  onChange={setBoletimQuery}
                  placeholder="Filtrar #código, veículo, QRU, apoio..."
                  className="w-full sm:w-72"
                />
              </div>

              {filteredBoletins.length === 0 ? (
                <div className="p-5">
                  <EmptyState
                    icon={<ShieldAlert className="size-4" />}
                    title={
                      boletimQuery.trim()
                        ? "Nenhum boletim corresponde à busca"
                        : "Sem boletins vinculados"
                    }
                    description={
                      boletimQuery.trim()
                        ? `Nenhum registro encontrado para "${boletimQuery.trim()}".`
                        : "Este piloto ainda não possui apreensões registradas."
                    }
                    action={
                      boletimQuery.trim() ? (
                        <button
                          type="button"
                          onClick={() => setBoletimQuery("")}
                          className="pressable h-8 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-muted)] px-3 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                        >
                          Limpar busca
                        </button>
                      ) : undefined
                    }
                  />
                </div>
              ) : (
                <div className="max-h-[540px] divide-y divide-[var(--border-subtle)] overflow-y-auto">
                  {filteredBoletins.map((ap) => (
                    <button
                      key={ap.id}
                      type="button"
                      onClick={() => setSelectedApreensao(ap)}
                      className={cn(
                        "group flex w-full flex-col gap-2 px-5 py-3 text-left transition-colors duration-100 hover:bg-[var(--bg-hover)] sm:flex-row sm:items-center sm:justify-between",
                        ap.status === "anulada" && "opacity-65"
                      )}
                    >
                      <div className="flex min-w-0 items-start gap-3 sm:items-center">
                        <BulletinCodeBadge
                          codigo={ap.codigo}
                          qrus={ap.qrus}
                          status={ap.status}
                        />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="truncate text-[13px] font-medium text-[var(--text-primary)]">
                              {ap.veiculo}
                            </span>
                            {ap.status === "anulada" && <Badge variant="danger">Anulada</Badge>}
                            {ap.tem_foto && (
                              <Camera
                                className="size-3 shrink-0 text-[var(--text-tertiary)]"
                                aria-label="Com foto"
                              />
                            )}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            {ap.qrus.map((qru) => (
                              <Badge key={qru} variant="default">
                                {qru}
                              </Badge>
                            ))}
                            {ap.apoios.map((apoio) => (
                              <Badge key={apoio} variant="outline">
                                {apoio}
                              </Badge>
                            ))}
                          </div>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center justify-between gap-2 sm:justify-end">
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

            {/* Editorial Cargo / Promotion Timeline — clean rail, ZERO card per item */}
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 xl:col-span-4">
              <div className="mb-5">
                <h3 className="text-sm font-medium text-[var(--text-primary)]">
                  Histórico de movimentações
                </h3>
                <p className="mt-0.5 text-[11px] text-[var(--text-tertiary)]">
                  Promoções, cargos e alterações cadastrais
                </p>
              </div>

              {detail.historico_cargos.length === 0 ? (
                <div className="py-10 text-center text-xs text-[var(--text-tertiary)]">
                  Nenhuma movimentação registrada no histórico.
                </div>
              ) : (
                <ol className="relative ml-1.5 space-y-5 border-l border-[var(--border-subtle)] pl-4">
                  {detail.historico_cargos.map((ev) => {
                    const changes: { label: string; before: string | null; after: string | null }[] = [];
                    if (ev.patente_anterior !== ev.patente_nova && (ev.patente_anterior || ev.patente_nova)) {
                      changes.push({
                        label: "Patente",
                        before: ev.patente_anterior,
                        after: ev.patente_nova,
                      });
                    }
                    if (ev.cargo_anterior !== ev.cargo_novo && (ev.cargo_anterior || ev.cargo_novo)) {
                      changes.push({
                        label: "Cargo",
                        before: ev.cargo_anterior,
                        after: ev.cargo_novo,
                      });
                    }
                    if (ev.nome_anterior !== ev.nome_novo && (ev.nome_anterior || ev.nome_novo)) {
                      changes.push({
                        label: "QRA",
                        before: ev.nome_anterior,
                        after: ev.nome_novo,
                      });
                    }
                    if (
                      ev.passaporte_anterior !== ev.passaporte_novo &&
                      (ev.passaporte_anterior || ev.passaporte_novo)
                    ) {
                      changes.push({
                        label: "Passaporte",
                        before: ev.passaporte_anterior,
                        after: ev.passaporte_novo,
                      });
                    }

                    return (
                      <li key={ev.id} className="relative">
                        <span
                          aria-hidden="true"
                          className="absolute -left-[20.5px] top-1 size-2 rounded-full bg-[var(--text-tertiary)] ring-4 ring-[var(--bg-surface)]"
                        />
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <span className="text-xs font-medium text-[var(--text-primary)]">
                            {getOrigemLabel(ev.origem)}
                          </span>
                          {ev.criado_em_brt && (
                            <span className="font-mono-tabular text-[10px] text-[var(--text-tertiary)]">
                              {ev.criado_em_brt}
                            </span>
                          )}
                        </div>

                        {changes.length > 0 ? (
                          <div className="mt-1.5 space-y-1">
                            {changes.map((c) => (
                              <div
                                key={c.label}
                                className="flex flex-wrap items-center gap-1.5 text-xs"
                              >
                                <span className="text-[11px] text-[var(--text-tertiary)]">
                                  {c.label}:
                                </span>
                                <span className="text-[var(--text-secondary)]">
                                  {c.before || "—"}
                                </span>
                                <ArrowRight className="size-3 text-[var(--text-tertiary)]" />
                                <span className="font-medium text-[var(--text-primary)]">
                                  {c.after || "—"}
                                </span>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <div className="mt-1 text-xs text-[var(--text-tertiary)]">
                            Registro atualizado sem alteração de campos.
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ol>
              )}
            </div>
          </section>
        </>
      ) : null}

      <ApreensaoDetailModal
        apreensao={selectedApreensao}
        onClose={() => setSelectedApreensao(null)}
      />
    </div>
  );
}
