import { useEffect, useMemo, useState } from "react";
import { Camera, ChevronRight, LayoutGrid, List, RotateCcw, ShieldAlert } from "lucide-react";
import { api } from "../lib/api";
import { cn } from "../lib/cn";
import { getCrimeColor } from "../lib/crimeColor";
import { formatNumber } from "../lib/format";
import { useMeta } from "../context/MetaContext";
import type {
  ApreensaoStatusFilter,
  ApreensaoSummary,
  PeriodFilterValue,
} from "../types/api";
import { SearchInput } from "../components/ui/SearchInput";
import { PeriodFilter } from "../components/ui/PeriodFilter";
import { CustomSelect, type SelectOption } from "../components/ui/CustomSelect";
import { SyncButton } from "../components/ui/SyncButton";
import { Badge } from "../components/ui/Badge";
import { BulletinCodeBadge } from "../components/ui/BulletinCodeBadge";
import { PilotAvatar } from "../components/ui/PilotAvatar";
import { EmptyState } from "../components/ui/EmptyState";
import { Skeleton } from "../components/ui/Skeleton";
import { ApreensaoCard } from "../components/apreensoes/ApreensaoCard";
import { ApreensaoDetailModal } from "../components/apreensoes/ApreensaoDetailModal";

const STATUS_OPTIONS: SelectOption[] = [
  { value: "ativa", label: "Ativas" },
  { value: "anulada", label: "Anuladas" },
  { value: "todas", label: "Todas" },
];

export function ApreensoesPage() {
  const { meta, syncVersion } = useMeta();

  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [period, setPeriod] = useState<PeriodFilterValue>({ periodo: "all" });
  const [qruId, setQruId] = useState("");
  const [apoioId, setApoioId] = useState("");
  const [status, setStatus] = useState<ApreensaoStatusFilter>("ativa");
  const [onlyWithPhoto, setOnlyWithPhoto] = useState(false);
  const [viewMode, setViewMode] = useState<"list" | "grid">("list");

  const [apreensoes, setApreensoes] = useState<ApreensaoSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedApreensao, setSelectedApreensao] = useState<ApreensaoSummary | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query.trim()), 220);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    api
      .getApreensoes({
        q: debouncedQuery || undefined,
        periodo: period.periodo,
        inicio: period.inicio,
        fim: period.fim,
        qru_id: qruId || undefined,
        apoio_id: apoioId || undefined,
        status,
        com_foto: onlyWithPhoto,
      })
      .then((res) => {
        if (!active) return;
        setApreensoes(res.apreensoes);
        setTotal(res.total);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Erro ao carregar boletins de apreensão.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [debouncedQuery, period, qruId, apoioId, status, onlyWithPhoto, syncVersion]);

  const qruOptions: SelectOption[] = useMemo(() => {
    const base: SelectOption[] = [{ value: "", label: "Todos os QRUs" }];
    if (!meta) return base;
    return [...base, ...meta.qrus.map((q) => ({ value: String(q.id), label: q.nome }))];
  }, [meta]);

  const apoioOptions: SelectOption[] = useMemo(() => {
    const base: SelectOption[] = [{ value: "", label: "Todos os apoios" }];
    if (!meta) return base;
    return [...base, ...meta.apoios.map((a) => ({ value: String(a.id), label: a.nome }))];
  }, [meta]);

  const hasFilters =
    Boolean(query.trim()) ||
    period.periodo !== "all" ||
    Boolean(qruId) ||
    Boolean(apoioId) ||
    status !== "ativa" ||
    onlyWithPhoto;

  function resetFilters() {
    setQuery("");
    setDebouncedQuery("");
    setPeriod({ periodo: "all" });
    setQruId("");
    setApoioId("");
    setStatus("ativa");
    setOnlyWithPhoto(false);
  }

  return (
    <div className="space-y-5">
      {/* Editorial Header — flush on canvas */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-baseline gap-2.5">
            <h1 className="font-display text-xl font-semibold tracking-tight text-[var(--text-primary)]">
              Apreensões
            </h1>
            <span className="font-mono-tabular text-xs text-[var(--text-tertiary)]">
              {loading ? "—" : formatNumber(total)}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-[var(--text-tertiary)]">
            Boletins operacionais com registros fotográficos e filtros rápidos
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <PeriodFilter value={period} onChange={setPeriod} />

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

      {/* Inline Filter Bar — directly on canvas, ZERO enclosing outer box! */}
      <div className="space-y-2.5">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-12">
          <div className="sm:col-span-2 lg:col-span-4">
            <SearchInput
              value={query}
              onChange={setQuery}
              placeholder="Buscar #0004, veículo, QRU, participante, apoio..."
            />
          </div>

          <div className="lg:col-span-2">
            <CustomSelect
              value={qruId}
              onChange={setQruId}
              options={qruOptions}
              searchable
              ariaLabel="Filtrar por tipo de QRU"
            />
          </div>

          <div className="lg:col-span-2">
            <CustomSelect
              value={apoioId}
              onChange={setApoioId}
              options={apoioOptions}
              searchable
              ariaLabel="Filtrar por grupamento de apoio"
            />
          </div>

          <div className="lg:col-span-2">
            <CustomSelect
              value={status}
              onChange={(v) => setStatus(v as ApreensaoStatusFilter)}
              options={STATUS_OPTIONS}
              ariaLabel="Filtrar por status do boletim"
            />
          </div>

          <div className="lg:col-span-2">
            <button
              type="button"
              role="switch"
              aria-checked={onlyWithPhoto}
              onClick={() => setOnlyWithPhoto((prev) => !prev)}
              className={cn(
                "pressable flex h-[34px] w-full items-center justify-between gap-2 rounded-lg border px-2.5 text-xs font-medium transition-colors duration-150",
                onlyWithPhoto
                  ? "border-[var(--border-default)] bg-[var(--bg-elevated)] text-[var(--text-primary)]"
                  : "border-[var(--border-subtle)] bg-[var(--bg-muted)] text-[var(--text-secondary)] hover:border-[var(--border-default)] hover:text-[var(--text-primary)]"
              )}
            >
              <span className="flex min-w-0 items-center gap-1.5">
                <Camera className="size-3.5 shrink-0 text-[var(--text-tertiary)]" strokeWidth={1.75} />
                <span className="truncate">Com foto</span>
              </span>
              <span
                className={cn(
                  "relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors duration-150",
                  onlyWithPhoto ? "bg-[var(--btn-primary-bg)]" : "bg-[var(--border-default)]"
                )}
              >
                <span
                  className={cn(
                    "inline-block size-3 rounded-full transition-transform duration-150",
                    onlyWithPhoto
                      ? "translate-x-3.5 bg-[var(--btn-primary-text)]"
                      : "translate-x-0.5 bg-[var(--bg-canvas)]"
                  )}
                />
              </span>
            </button>
          </div>
        </div>

        {hasFilters && (
          <div className="flex items-center justify-between text-xs text-[var(--text-tertiary)]">
            <span>
              <span className="font-mono-tabular font-medium text-[var(--text-primary)]">
                {loading ? "—" : formatNumber(total)}
              </span>{" "}
              {total === 1 ? "boletim encontrado" : "boletins encontrados"}
            </span>
            <button
              type="button"
              onClick={resetFilters}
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

      {/* Results — Default Precision List or Card Grid */}
      {loading ? (
        viewMode === "list" ? (
          <div className="overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
            <div className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-5 py-3">
              <Skeleton className="h-3 w-52" />
            </div>
            <div className="divide-y divide-[var(--border-subtle)]">
              {Array.from({ length: 7 }).map((_, idx) => (
                <div key={idx} className="flex items-center justify-between gap-4 px-5 py-3.5">
                  <div className="flex items-center gap-3">
                    <Skeleton className="h-5 w-16 rounded-md" />
                    <Skeleton className="h-4 w-32" />
                  </div>
                  <Skeleton className="hidden h-5 w-36 md:block" />
                  <Skeleton className="hidden h-5 w-28 lg:block" />
                  <Skeleton className="h-3.5 w-24" />
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {Array.from({ length: 8 }).map((_, idx) => (
              <div
                key={idx}
                className="overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
              >
                <Skeleton className="aspect-[16/9] w-full rounded-none" />
                <div className="space-y-2.5 p-4">
                  <Skeleton className="h-4 w-3/4" />
                  <Skeleton className="h-3 w-1/2" />
                  <div className="flex gap-1.5 pt-1">
                    <Skeleton className="h-5 w-16" />
                    <Skeleton className="h-5 w-14" />
                  </div>
                  <Skeleton className="mt-3 h-7 w-full" />
                </div>
              </div>
            ))}
          </div>
        )
      ) : apreensoes.length === 0 ? (
        <EmptyState
          icon={<ShieldAlert className="size-4" />}
          title="Nenhum boletim encontrado"
          description="Não há apreensões que correspondam aos filtros ativos no momento."
          action={
            hasFilters ? (
              <button
                type="button"
                onClick={resetFilters}
                className="pressable h-8 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-muted)] px-3 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
              >
                Limpar filtros
              </button>
            ) : undefined
          }
        />
      ) : viewMode === "list" ? (
        <div className="overflow-x-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          <table className="w-full border-collapse text-left text-[13px]">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[11px] font-medium text-[var(--text-tertiary)]">
                <th className="px-5 py-3 font-medium">Boletim</th>
                <th className="px-4 py-3 font-medium">Veículo</th>
                <th className="px-4 py-3 font-medium">Crime / QRU</th>
                <th className="hidden px-4 py-3 font-medium lg:table-cell">Apoio</th>
                <th className="hidden px-4 py-3 font-medium md:table-cell">Equipe</th>
                <th className="px-4 py-3 text-right font-medium">Data (BRT)</th>
                <th className="w-10 px-3 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {apreensoes.map((ap) => {
                const isAnulada = ap.status === "anulada";
                const visibleParticipants = ap.participantes.slice(0, 3);
                return (
                  <tr
                    key={ap.id}
                    tabIndex={0}
                    role="button"
                    onClick={() => setSelectedApreensao(ap)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setSelectedApreensao(ap);
                      }
                    }}
                    className={cn(
                      "group cursor-pointer transition-colors duration-100 hover:bg-[var(--bg-hover)] focus-visible:bg-[var(--bg-hover)] focus-visible:outline-none",
                      isAnulada && "opacity-65"
                    )}
                  >
                    <td className="whitespace-nowrap px-5 py-3">
                      <BulletinCodeBadge
                        codigo={ap.codigo}
                        qrus={ap.qrus}
                        status={ap.status}
                      />
                    </td>

                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span className="max-w-[200px] truncate font-medium text-[var(--text-primary)]">
                          {ap.veiculo || "Veículo não informado"}
                        </span>
                        {ap.tem_foto && (
                          <span
                            title="Possui comprovante fotográfico"
                            className="inline-flex shrink-0 text-[var(--text-tertiary)]"
                          >
                            <Camera className="size-3.5" strokeWidth={1.75} />
                          </span>
                        )}
                        {isAnulada && <Badge variant="danger">Anulada</Badge>}
                      </div>
                    </td>

                    <td className="px-4 py-3">
                      {ap.qrus.length > 0 ? (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {ap.qrus.slice(0, 2).map((qru) => (
                            <span
                              key={qru}
                              className="inline-flex max-w-[210px] items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-muted)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]"
                            >
                              <span
                                className="inline-block size-1.5 shrink-0 rounded-full"
                                style={{ backgroundColor: getCrimeColor(qru) }}
                              />
                              <span className="truncate">{qru}</span>
                            </span>
                          ))}
                          {ap.qrus.length > 2 && (
                            <Badge variant="outline">+{ap.qrus.length - 2}</Badge>
                          )}
                        </div>
                      ) : (
                        <span className="text-xs text-[var(--text-tertiary)]">—</span>
                      )}
                    </td>

                    <td className="hidden px-4 py-3 lg:table-cell">
                      {ap.apoios.length > 0 ? (
                        <div className="flex flex-wrap items-center gap-1">
                          {ap.apoios.slice(0, 2).map((apoio) => (
                            <Badge key={apoio} variant="outline">
                              {apoio}
                            </Badge>
                          ))}
                          {ap.apoios.length > 2 && (
                            <Badge variant="outline">+{ap.apoios.length - 2}</Badge>
                          )}
                        </div>
                      ) : (
                        <span className="text-xs text-[var(--text-tertiary)]">—</span>
                      )}
                    </td>

                    <td className="hidden px-4 py-3 md:table-cell">
                      {ap.participantes.length > 0 ? (
                        <div className="flex items-center gap-2">
                          <div className="flex -space-x-1.5">
                            {visibleParticipants.map((p) => (
                              <PilotAvatar
                                key={p.discord_id}
                                src={p.avatar_url}
                                name={p.apelido}
                                size="xs"
                                className="ring-2 ring-[var(--bg-surface)]"
                              />
                            ))}
                          </div>
                          <span className="max-w-[165px] truncate text-xs text-[var(--text-secondary)]">
                            {ap.participantes[0].apelido}
                            {ap.participantes.length > 1
                              ? ` +${ap.participantes.length - 1}`
                              : ""}
                          </span>
                        </div>
                      ) : (
                        <span className="text-xs text-[var(--text-tertiary)]">—</span>
                      )}
                    </td>

                    <td className="font-mono-tabular whitespace-nowrap px-4 py-3 text-right text-xs text-[var(--text-tertiary)]">
                      {ap.data_brt}
                    </td>

                    <td className="px-3 py-3 text-right">
                      <ChevronRight className="inline-block size-3.5 text-[var(--text-tertiary)] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-[var(--text-primary)]" />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {apreensoes.map((ap) => (
            <ApreensaoCard
              key={ap.id}
              apreensao={ap}
              onSelect={setSelectedApreensao}
            />
          ))}
        </div>
      )}

      <ApreensaoDetailModal
        apreensao={selectedApreensao}
        onClose={() => setSelectedApreensao(null)}
      />
    </div>
  );
}
