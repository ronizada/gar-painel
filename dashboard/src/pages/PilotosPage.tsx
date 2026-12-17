import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ChevronRight,
  Clock,
  LayoutGrid,
  List,
  RotateCcw,
  Users,
} from "lucide-react";
import { api } from "../lib/api";
import { cn } from "../lib/cn";
import { formatDaysInUnit, formatNumber } from "../lib/format";
import { useMeta } from "../context/MetaContext";
import type {
  PilotSortOrder,
  PilotStatusFilter,
  PilotSummary,
} from "../types/api";
import { SearchInput } from "../components/ui/SearchInput";
import { CustomSelect, type SelectOption } from "../components/ui/CustomSelect";
import { SyncButton } from "../components/ui/SyncButton";
import { PilotAvatar } from "../components/ui/PilotAvatar";
import { Badge } from "../components/ui/Badge";
import { EmptyState } from "../components/ui/EmptyState";
import { MetricStrip, MetricStripSkeleton } from "../components/ui/KpiCard";
import { Skeleton } from "../components/ui/Skeleton";

const SORT_OPTIONS: SelectOption[] = [
  { value: "hierarquia", label: "Hierarquia (padrão)" },
  { value: "nome_asc", label: "Nome (A–Z)" },
  { value: "nome_desc", label: "Nome (Z–A)" },
  { value: "tempo_desc", label: "Mais tempo no grupamento" },
  { value: "tempo_asc", label: "Mais recente" },
  { value: "cargo", label: "Cargo interno" },
  { value: "apreensoes", label: "Mais apreensões" },
];

const STATUS_OPTIONS: SelectOption[] = [
  { value: "ativos", label: "Ativos" },
  { value: "inativos", label: "Inativos" },
  { value: "todos", label: "Todos" },
];

export function PilotosPage() {
  const navigate = useNavigate();
  const { meta, syncVersion } = useMeta();

  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [ordenar, setOrdenar] = useState<PilotSortOrder>("hierarquia");
  const [cargoId, setCargoId] = useState("");
  const [patenteId, setPatenteId] = useState("");
  const [status, setStatus] = useState<PilotStatusFilter>("ativos");
  const [viewMode, setViewMode] = useState<"grid" | "list">("list");

  const [pilotos, setPilotos] = useState<PilotSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query.trim()), 220);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    api
      .getPilotos({
        q: debouncedQuery || undefined,
        ordenar,
        cargo_id: cargoId || undefined,
        patente_id: patenteId || undefined,
        status,
      })
      .then((res) => {
        if (!active) return;
        setPilotos(res.pilotos);
        setTotal(res.total);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Erro ao carregar lista de pilotos.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [debouncedQuery, ordenar, cargoId, patenteId, status, syncVersion]);

  const cargoOptions: SelectOption[] = useMemo(() => {
    const base: SelectOption[] = [{ value: "", label: "Todos os cargos" }];
    if (!meta) return base;
    const sorted = [...meta.cargos_internos].sort((a, b) => b.ordem - a.ordem);
    return [...base, ...sorted.map((c) => ({ value: String(c.id), label: c.nome }))];
  }, [meta]);

  const patenteOptions: SelectOption[] = useMemo(() => {
    const base: SelectOption[] = [{ value: "", label: "Todas as patentes" }];
    if (!meta) return base;
    const sorted = [...meta.patentes].sort((a, b) => b.ordem - a.ordem);
    return [
      ...base,
      ...sorted.map((p) => ({ value: String(p.id), label: p.nome, meta: p.sigla })),
    ];
  }, [meta]);

  const hasActiveFilters =
    Boolean(query.trim()) ||
    Boolean(cargoId) ||
    Boolean(patenteId) ||
    status !== "ativos" ||
    ordenar !== "hierarquia";

  const rosterSummary = useMemo(() => {
    const withSeizures = pilotos.filter((p) => p.stats.total > 0).length;
    const totalSemana = pilotos.reduce((acc, p) => acc + p.stats.semana, 0);
    const totalGeral = pilotos.reduce((acc, p) => acc + p.stats.total, 0);
    const topPilot = pilotos.reduce<PilotSummary | null>(
      (best, curr) => (!best || curr.stats.total > best.stats.total ? curr : best),
      null
    );
    return { withSeizures, totalSemana, totalGeral, topPilot };
  }, [pilotos]);

  function clearFilters() {
    setQuery("");
    setDebouncedQuery("");
    setCargoId("");
    setPatenteId("");
    setStatus("ativos");
    setOrdenar("hierarquia");
  }

  return (
    <div className="space-y-5">
      {/* Editorial Header — flush on canvas */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-baseline gap-2.5">
            <h1 className="font-display text-xl font-semibold tracking-tight text-[var(--text-primary)]">
              Pilotos
            </h1>
            <span className="font-mono-tabular text-xs text-[var(--text-tertiary)]">
              {loading ? "—" : formatNumber(total)}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-[var(--text-tertiary)]">
            Hierarquia, cargos internos e produtividade do efetivo
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div
            role="group"
            aria-label="Modo de visualização"
            className="inline-flex items-center gap-0.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-0.5"
          >
            <button
              type="button"
              onClick={() => setViewMode("list")}
              aria-label="Visualização em lista"
              aria-pressed={viewMode === "list"}
              className={cn(
                "pressable flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors duration-150",
                viewMode === "list"
                  ? "text-[var(--text-primary)]"
                  : "text-[var(--text-tertiary)] hover:text-[var(--text-primary)]"
              )}
              style={
                viewMode === "list"
                  ? {
                      backgroundColor: "var(--segment-active-bg)",
                      boxShadow: "var(--segment-active-shadow)",
                    }
                  : undefined
              }
            >
              <List className="size-3.5" strokeWidth={1.75} />
              <span className="hidden sm:inline">Lista</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("grid")}
              aria-label="Visualização em grade"
              aria-pressed={viewMode === "grid"}
              className={cn(
                "pressable flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors duration-150",
                viewMode === "grid"
                  ? "text-[var(--text-primary)]"
                  : "text-[var(--text-tertiary)] hover:text-[var(--text-primary)]"
              )}
              style={
                viewMode === "grid"
                  ? {
                      backgroundColor: "var(--segment-active-bg)",
                      boxShadow: "var(--segment-active-shadow)",
                    }
                  : undefined
              }
            >
              <LayoutGrid className="size-3.5" strokeWidth={1.75} />
              <span className="hidden sm:inline">Grade</span>
            </button>
          </div>

          <SyncButton compact className="hidden lg:inline-flex" />
        </div>
      </div>

      {/* Executive Roster Summary Strip */}
      {loading ? (
        <MetricStripSkeleton columns={4} />
      ) : (
        <MetricStrip
          columns={4}
          items={[
            {
              label: "Efetivo listado",
              value: formatNumber(total),
              sublabel:
                status === "ativos"
                  ? "Integrantes ativos"
                  : status === "inativos"
                    ? "Integrantes inativos"
                    : "Ativos e inativos",
            },
            {
              label: "Com apreensão",
              value: formatNumber(rosterSummary.withSeizures),
              sublabel:
                total > 0
                  ? `${Math.round((rosterSummary.withSeizures / total) * 100)}% do recorte`
                  : "Sem registros",
            },
            {
              label: "Participações na semana",
              value: formatNumber(rosterSummary.totalSemana),
              sublabel: "Janela Dom → Sáb (BRT)",
            },
            {
              label: "Maior produtividade",
              value:
                rosterSummary.topPilot && rosterSummary.topPilot.stats.total > 0
                  ? formatNumber(rosterSummary.topPilot.stats.total)
                  : "0",
              sublabel:
                rosterSummary.topPilot && rosterSummary.topPilot.stats.total > 0
                  ? rosterSummary.topPilot.apelido_oficial
                  : "Aguardando boletins",
            },
          ]}
        />
      )}

      {/* Inline Filter Bar — directly on canvas, ZERO enclosing box! */}
      <div className="space-y-2.5">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-12">
          <div className="sm:col-span-2 md:col-span-4">
            <SearchInput
              value={query}
              onChange={setQuery}
              placeholder="Buscar QRA, apelido, passaporte, patente..."
            />
          </div>

          <div className="md:col-span-2">
            <CustomSelect
              value={ordenar}
              onChange={(v) => setOrdenar(v as PilotSortOrder)}
              options={SORT_OPTIONS}
              ariaLabel="Ordenar pilotos"
            />
          </div>

          <div className="md:col-span-2">
            <CustomSelect
              value={cargoId}
              onChange={setCargoId}
              options={cargoOptions}
              ariaLabel="Filtrar por cargo interno"
            />
          </div>

          <div className="md:col-span-2">
            <CustomSelect
              value={patenteId}
              onChange={setPatenteId}
              options={patenteOptions}
              searchable
              ariaLabel="Filtrar por patente"
            />
          </div>

          <div className="md:col-span-2">
            <CustomSelect
              value={status}
              onChange={(v) => setStatus(v as PilotStatusFilter)}
              options={STATUS_OPTIONS}
              ariaLabel="Filtrar por status"
            />
          </div>
        </div>

        {hasActiveFilters && (
          <div className="flex items-center justify-between text-xs text-[var(--text-tertiary)]">
            <span>
              Exibindo{" "}
              <span className="font-mono-tabular font-medium text-[var(--text-primary)]">
                {loading ? "—" : formatNumber(total)}
              </span>{" "}
              {total === 1 ? "resultado filtrado" : "resultados filtrados"}
            </span>
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex items-center gap-1 text-xs text-[var(--text-tertiary)] transition-colors hover:text-[var(--text-primary)]"
            >
              <RotateCcw className="size-3" />
              <span>Limpar filtros</span>
            </button>
          </div>
        )}
      </div>

      {/* Error */}
      {error && (
        <div
          className="rounded-xl border p-4 text-xs sm:text-sm"
          style={{
            backgroundColor: "var(--status-danger-bg)",
            borderColor: "var(--status-danger-border)",
            color: "var(--status-danger-text)",
          }}
        >
          {error}
        </div>
      )}

      {/* Loading Skeletons */}
      {loading ? (
        viewMode === "list" ? (
          <div className="overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
            <div className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-5 py-3">
              <Skeleton className="h-3 w-48" />
            </div>
            <div className="divide-y divide-[var(--border-subtle)]">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div key={idx} className="flex items-center justify-between gap-4 px-5 py-3.5">
                  <div className="flex items-center gap-3">
                    <Skeleton className="size-8 rounded-full" />
                    <div className="space-y-1.5">
                      <Skeleton className="h-3.5 w-36" />
                      <Skeleton className="h-3 w-24" />
                    </div>
                  </div>
                  <Skeleton className="h-3.5 w-24" />
                  <Skeleton className="hidden h-3.5 w-24 md:block" />
                  <Skeleton className="h-3.5 w-16" />
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
              >
                <div className="flex items-center gap-3">
                  <Skeleton className="size-11 rounded-full" />
                  <div className="flex-1 space-y-2">
                    <Skeleton className="h-4 w-3/4" />
                    <Skeleton className="h-3 w-1/2" />
                  </div>
                </div>
                <div className="mt-4 flex gap-2">
                  <Skeleton className="h-5 w-20" />
                  <Skeleton className="h-5 w-24" />
                </div>
                <Skeleton className="mt-4 h-9 w-full rounded-lg" />
              </div>
            ))}
          </div>
        )
      ) : pilotos.length === 0 ? (
        <EmptyState
          icon={<Users className="size-4" />}
          title="Nenhum piloto encontrado"
          description="Ajuste os critérios de pesquisa ou filtros de cargo, patente e status para visualizar o efetivo."
          action={
            hasActiveFilters ? (
              <button
                type="button"
                onClick={clearFilters}
                className="pressable h-8 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-muted)] px-3 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
              >
                Redefinir filtros
              </button>
            ) : undefined
          }
        />
      ) : viewMode === "list" ? (
        /* Default Precision Table / List View */
        <div className="overflow-x-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          <table className="w-full border-collapse text-left text-[13px]">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[11px] font-medium text-[var(--text-tertiary)]">
                <th className="px-5 py-3 font-medium">Piloto</th>
                <th className="px-4 py-3 font-medium">Patente</th>
                <th className="px-4 py-3 font-medium">Cargo interno</th>
                <th className="px-4 py-3 font-medium">Tempo na G.A.R</th>
                <th className="hidden px-4 py-3 text-right font-medium xl:table-cell">Hoje</th>
                <th className="px-4 py-3 text-right font-medium">Semana</th>
                <th className="px-4 py-3 text-right font-medium">Total</th>
                <th className="w-10 px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {pilotos.map((pilot) => (
                <tr
                  key={pilot.discord_id}
                  onClick={() => navigate(`/pilotos/${pilot.discord_id}`)}
                  className={cn(
                    "group cursor-pointer transition-colors duration-100 hover:bg-[var(--bg-hover)]",
                    !pilot.ativo && "opacity-65"
                  )}
                >
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-3">
                      <PilotAvatar
                        src={pilot.avatar_url}
                        name={pilot.apelido_oficial}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="truncate font-medium text-[var(--text-primary)]">
                            {pilot.apelido_oficial}
                          </span>
                          {!pilot.ativo && <Badge variant="danger">Inativo</Badge>}
                        </div>
                        <div className="text-[11px] text-[var(--text-tertiary)]">
                          {pilot.nome_rp}
                          {pilot.passaporte_id && (
                            <span className="font-mono-tabular ml-1.5">#{pilot.passaporte_id}</span>
                          )}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-xs text-[var(--text-secondary)]">
                    {pilot.patente ? (
                      <span>
                        {pilot.patente.nome}{" "}
                        <span className="font-mono-tabular text-[var(--text-tertiary)]">
                          ({pilot.patente.sigla})
                        </span>
                      </span>
                    ) : (
                      <span className="text-[var(--text-tertiary)]">—</span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-xs text-[var(--text-secondary)]">
                    {pilot.cargo_interno ? (
                      <Badge variant="default">{pilot.cargo_interno.nome}</Badge>
                    ) : (
                      <span className="text-[var(--text-tertiary)]">—</span>
                    )}
                  </td>
                  <td className="font-mono-tabular whitespace-nowrap px-4 py-3 text-xs text-[var(--text-secondary)]">
                    {formatDaysInUnit(pilot.dias_no_grupamento)}
                  </td>
                  <td className="font-mono-tabular hidden whitespace-nowrap px-4 py-3 text-right text-xs text-[var(--text-tertiary)] xl:table-cell">
                    {formatNumber(pilot.stats.hoje)}
                  </td>
                  <td className="font-mono-tabular whitespace-nowrap px-4 py-3 text-right text-xs font-medium text-[var(--text-secondary)]">
                    {formatNumber(pilot.stats.semana)}
                  </td>
                  <td className="font-mono-tabular whitespace-nowrap px-4 py-3 text-right text-xs font-semibold text-[var(--text-primary)]">
                    {formatNumber(pilot.stats.total)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <ChevronRight className="ml-auto size-3.5 text-[var(--text-tertiary)] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-[var(--text-primary)]" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        /* Optional Grid View — clean hairline cards, ZERO nested box footer */
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {pilotos.map((pilot) => (
            <button
              key={pilot.discord_id}
              type="button"
              onClick={() => navigate(`/pilotos/${pilot.discord_id}`)}
              className={cn(
                "card-interactive pressable group flex flex-col justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 text-left",
                !pilot.ativo && "opacity-70"
              )}
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <PilotAvatar
                      src={pilot.avatar_url}
                      name={pilot.apelido_oficial}
                      size="lg"
                    />
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-[var(--text-primary)]">
                        {pilot.apelido_oficial}
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
                        <span className="truncate">{pilot.nome_rp}</span>
                        {pilot.passaporte_id && (
                          <span className="font-mono-tabular text-[var(--text-tertiary)]">
                            #{pilot.passaporte_id}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="mt-1 size-4 shrink-0 text-[var(--text-tertiary)] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-[var(--text-primary)]" />
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  {pilot.patente && (
                    <Badge variant="default">
                      {pilot.patente.nome} ({pilot.patente.sigla})
                    </Badge>
                  )}
                  {pilot.cargo_interno && (
                    <Badge variant="outline">{pilot.cargo_interno.nome}</Badge>
                  )}
                  {!pilot.ativo && <Badge variant="danger">Inativo</Badge>}
                </div>
              </div>

              {/* Clean Hairline Footer Stats — no inner box */}
              <div className="mt-4 grid grid-cols-3 divide-x divide-[var(--border-subtle)] border-t border-[var(--border-subtle)] pt-3">
                <div className="pr-2">
                  <div className="text-[11px] text-[var(--text-tertiary)]">Tempo</div>
                  <div className="font-mono-tabular mt-0.5 flex items-center gap-1 text-xs font-medium text-[var(--text-primary)]">
                    <Clock className="size-3 text-[var(--text-tertiary)]" />
                    <span className="truncate">{formatDaysInUnit(pilot.dias_no_grupamento)}</span>
                  </div>
                </div>
                <div className="px-3">
                  <div className="text-[11px] text-[var(--text-tertiary)]">Semana</div>
                  <div className="font-mono-tabular mt-0.5 text-xs font-semibold text-[var(--text-primary)]">
                    {formatNumber(pilot.stats.semana)}
                  </div>
                </div>
                <div className="pl-3">
                  <div className="text-[11px] text-[var(--text-tertiary)]">Total</div>
                  <div className="font-mono-tabular mt-0.5 text-xs font-semibold text-[var(--text-primary)]">
                    {formatNumber(pilot.stats.total)}
                  </div>
                </div>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
