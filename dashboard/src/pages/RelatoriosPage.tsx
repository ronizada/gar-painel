import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Archive,
  Bookmark,
  Check,
  Download,
  FileDown,
  FileText,
  FolderOpen,
  Loader2,
  Moon,
  Sun,
  Trash2,
  X,
} from "lucide-react";
import { api } from "../lib/api";
import { cn } from "../lib/cn";
import {
  exportReportAsPdf,
  exportReportAsPng,
  type ReportDocTheme,
} from "../lib/exportReport";
import { formatNumber, getCategoryLabel } from "../lib/format";
import { useMeta } from "../context/MetaContext";
import { useToast } from "../context/ToastContext";
import type {
  GeneratedReportPayload,
  PeriodFilterValue,
  PilotSummary,
  ReportCategory,
  SavedReportSummary,
} from "../types/api";
import { PeriodFilter } from "../components/ui/PeriodFilter";
import { CustomSelect, type SelectOption } from "../components/ui/CustomSelect";
import { SearchInput } from "../components/ui/SearchInput";
import { SyncButton } from "../components/ui/SyncButton";
import { Badge } from "../components/ui/Badge";
import { EmptyState } from "../components/ui/EmptyState";
import { ConfirmDialog } from "../components/ui/ConfirmDialog";
import { Skeleton } from "../components/ui/Skeleton";
import { OfficialReportDocument } from "../components/relatorios/OfficialReportDocument";

const CATEGORY_OPTIONS: SelectOption[] = [
  { value: "geral", label: "Geral G.A.R" },
  { value: "piloto", label: "Por piloto" },
  { value: "cargo", label: "Por cargo interno" },
  { value: "qru", label: "Por tipo de QRU" },
  { value: "apoio", label: "Por grupamento de apoio" },
];

export function RelatoriosPage() {
  const { meta, syncVersion } = useMeta();
  const { toast } = useToast();

  const [activeTab, setActiveTab] = useState<"gerar" | "salvos">("gerar");
  const [docTheme, setDocTheme] = useState<ReportDocTheme>("light");

  // Generator controls
  const [period, setPeriod] = useState<PeriodFilterValue>({ periodo: "7d" });
  const [categoria, setCategoria] = useState<ReportCategory>("geral");
  const [filtroId, setFiltroId] = useState<string>("");
  const [pilotsList, setPilotsList] = useState<PilotSummary[]>([]);

  // Active report preview state
  const [report, setReport] = useState<GeneratedReportPayload | null>(null);
  const [activeTitle, setActiveTitle] = useState("");
  const [loadedFromSavedTitle, setLoadedFromSavedTitle] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);

  // Save report state
  const [saveBarOpen, setSaveBarOpen] = useState(false);
  const [saveTitle, setSaveTitle] = useState("");
  const [saving, setSaving] = useState(false);

  // Export states
  const [exportingPng, setExportingPng] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);

  // Saved reports list
  const [savedQuery, setSavedQuery] = useState("");
  const [debouncedSavedQuery, setDebouncedSavedQuery] = useState("");
  const [savedReports, setSavedReports] = useState<SavedReportSummary[]>([]);
  const [savedTotal, setSavedTotal] = useState(0);
  const [loadingSaved, setLoadingSaved] = useState(false);
  const [openingSavedId, setOpeningSavedId] = useState<number | null>(null);

  // Delete confirmation dialog state
  const [deleteTarget, setDeleteTarget] = useState<SavedReportSummary | null>(null);
  const [deleting, setDeleting] = useState(false);

  const reportRef = useRef<HTMLDivElement>(null);
  const initialGeneratedRef = useRef(false);

  // Load pilots for category="piloto" select
  useEffect(() => {
    api
      .getPilotos({ status: "todos", ordenar: "hierarquia" })
      .then((res) => setPilotsList(res.pilotos))
      .catch(() => setPilotsList([]));
  }, [syncVersion]);

  // Debounce saved reports search
  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSavedQuery(savedQuery.trim()), 220);
    return () => window.clearTimeout(timer);
  }, [savedQuery]);

  const fetchSavedReports = useCallback(async (q?: string) => {
    setLoadingSaved(true);
    try {
      const res = await api.getRelatoriosSalvos(q || undefined);
      setSavedReports(res.relatorios);
      setSavedTotal(res.total);
    } catch {
      // keep existing state
    } finally {
      setLoadingSaved(false);
    }
  }, []);

  useEffect(() => {
    void fetchSavedReports(debouncedSavedQuery);
  }, [debouncedSavedQuery, fetchSavedReports]);

  // Dynamic category item options
  const filtroOptions: SelectOption[] = useMemo(() => {
    if (categoria === "piloto") {
      return pilotsList.map((p) => ({
        value: p.discord_id,
        label: p.apelido_oficial,
        description: [p.cargo_interno?.nome, p.patente?.nome].filter(Boolean).join(" · "),
        meta: p.passaporte_id ? `#${p.passaporte_id}` : undefined,
      }));
    }
    if (categoria === "cargo" && meta) {
      return [...meta.cargos_internos]
        .sort((a, b) => b.ordem - a.ordem)
        .map((c) => ({ value: String(c.id), label: c.nome }));
    }
    if (categoria === "qru" && meta) {
      return meta.qrus.map((q) => ({ value: String(q.id), label: q.nome }));
    }
    if (categoria === "apoio" && meta) {
      return meta.apoios.map((a) => ({ value: String(a.id), label: a.nome }));
    }
    return [];
  }, [categoria, pilotsList, meta]);

  // Reset filtroId when category changes
  useEffect(() => {
    if (categoria === "geral") {
      setFiltroId("");
      return;
    }
    if (filtroOptions.length > 0 && !filtroOptions.some((o) => o.value === filtroId)) {
      setFiltroId(filtroOptions[0].value);
    }
  }, [categoria, filtroOptions, filtroId]);

  const handleGenerate = useCallback(
    async (override?: {
      period?: PeriodFilterValue;
      categoria?: ReportCategory;
      filtroId?: string;
    }) => {
      const targetPeriod = override?.period ?? period;
      const targetCat = override?.categoria ?? categoria;
      const targetFiltro = override?.filtroId ?? filtroId;

      if (targetCat !== "geral" && !targetFiltro) {
        toast({
          title: "Selecione um item para o recorte",
          description: "Escolha o piloto, cargo, QRU ou apoio antes de gerar o relatório.",
          variant: "error",
        });
        return;
      }

      setGenerating(true);
      setGenError(null);
      setSaveBarOpen(false);

      try {
        const res = await api.gerarRelatorio({
          periodo: targetPeriod.periodo,
          inicio: targetPeriod.periodo === "custom" ? targetPeriod.inicio : undefined,
          fim: targetPeriod.periodo === "custom" ? targetPeriod.fim : undefined,
          categoria: targetCat,
          filtro_id: targetCat === "geral" ? null : targetFiltro,
        });
        setReport(res);
        setActiveTitle(res.titulo_sugerido);
        setSaveTitle(res.titulo_sugerido);
        setLoadedFromSavedTitle(null);
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Erro ao gerar relatório.";
        setGenError(msg);
        toast({ title: "Falha ao gerar relatório", description: msg, variant: "error" });
      } finally {
        setGenerating(false);
      }
    },
    [period, categoria, filtroId, toast]
  );

  // Auto-generate initial Geral 7d report once on mount
  useEffect(() => {
    if (initialGeneratedRef.current) return;
    initialGeneratedRef.current = true;
    void handleGenerate({ period: { periodo: "7d" }, categoria: "geral", filtroId: "" });
  }, [handleGenerate]);

  async function handleExportPng() {
    if (!report || !reportRef.current || exportingPng) return;
    setExportingPng(true);
    try {
      await exportReportAsPng(reportRef.current, activeTitle || report.titulo_sugerido, docTheme);
      toast({
        title: "Imagem PNG exportada",
        description: "O documento foi baixado em alta resolução.",
        variant: "success",
      });
    } catch (err) {
      toast({
        title: "Erro ao exportar PNG",
        description: err instanceof Error ? err.message : "Tente novamente em instantes.",
        variant: "error",
      });
    } finally {
      setExportingPng(false);
    }
  }

  async function handleExportPdf() {
    if (!report || exportingPdf) return;
    setExportingPdf(true);
    try {
      await exportReportAsPdf(report, activeTitle || report.titulo_sugerido, docTheme);
      toast({
        title: "Documento PDF (A4) exportado",
        description: "Relatório oficial vetorial salvo no seu dispositivo.",
        variant: "success",
      });
    } catch (err) {
      toast({
        title: "Erro ao exportar PDF",
        description: err instanceof Error ? err.message : "Tente novamente em instantes.",
        variant: "error",
      });
    } finally {
      setExportingPdf(false);
    }
  }

  async function handleSaveReport() {
    if (!report || saving) return;
    const finalTitle = saveTitle.trim() || report.titulo_sugerido;
    setSaving(true);
    try {
      await api.salvarRelatorio({
        titulo: finalTitle,
        categoria: report.categoria,
        filtro_label: report.filtro_label || getCategoryLabel(report.categoria),
        periodo_label: report.periodo.label,
        inicio_iso: report.periodo.inicio_iso,
        fim_iso: report.periodo.fim_iso,
        payload: report,
      });
      setActiveTitle(finalTitle);
      setSaveBarOpen(false);
      await fetchSavedReports(debouncedSavedQuery);
      toast({
        title: "Relatório salvo no arquivo",
        description: `"${finalTitle}" já está disponível em Relatórios salvos.`,
        variant: "success",
      });
    } catch (err) {
      toast({
        title: "Erro ao salvar relatório",
        description: err instanceof Error ? err.message : "Não foi possível salvar no servidor.",
        variant: "error",
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleOpenSavedReport(item: SavedReportSummary) {
    setOpeningSavedId(item.id);
    try {
      const detail = await api.getRelatorioSalvo(item.id);
      setReport(detail.payload);
      setActiveTitle(detail.titulo);
      setSaveTitle(detail.titulo);
      setLoadedFromSavedTitle(detail.titulo);
      setSaveBarOpen(false);
      setActiveTab("gerar");
      toast({
        title: "Relatório carregado na prévia",
        description: "Você pode consultar ou re-exportar em PNG e PDF.",
      });
    } catch (err) {
      toast({
        title: "Não foi possível abrir o relatório",
        description: err instanceof Error ? err.message : "Erro ao consultar registro salvo.",
        variant: "error",
      });
    } finally {
      setOpeningSavedId(null);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await api.excluirRelatorioSalvo(deleteTarget.id);
      toast({
        title: "Relatório excluído",
        description: `"${deleteTarget.titulo}" foi removido do arquivo.`,
        variant: "success",
      });
      setDeleteTarget(null);
      await fetchSavedReports(debouncedSavedQuery);
    } catch (err) {
      toast({
        title: "Falha ao excluir relatório",
        description: err instanceof Error ? err.message : "Erro ao remover registro.",
        variant: "error",
      });
    } finally {
      setDeleting(false);
    }
  }

  const filtroLabelByCategory: Record<Exclude<ReportCategory, "geral">, string> = {
    piloto: "Selecionar piloto",
    cargo: "Selecionar cargo interno",
    qru: "Selecionar tipo de QRU",
    apoio: "Selecionar grupamento de apoio",
  };

  return (
    <div className="space-y-6">
      {/* Editorial Header & Flat Segmented Tabs — flush on canvas */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-xl font-semibold tracking-tight text-[var(--text-primary)]">
            Relatórios
          </h1>
          <p className="mt-0.5 text-xs text-[var(--text-tertiary)]">
            Emissão executiva, exportação PDF/PNG e arquivo operacional
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="tablist"
            aria-label="Seções de relatórios"
            className="inline-flex items-center gap-0.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-0.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "gerar"}
              onClick={() => setActiveTab("gerar")}
              className={cn(
                "pressable inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors duration-150",
                activeTab === "gerar"
                  ? "text-[var(--text-primary)]"
                  : "text-[var(--text-tertiary)] hover:text-[var(--text-primary)]"
              )}
              style={
                activeTab === "gerar"
                  ? {
                      backgroundColor: "var(--segment-active-bg)",
                      boxShadow: "var(--segment-active-shadow)",
                    }
                  : undefined
              }
            >
              <FileText className="size-3.5" strokeWidth={1.75} />
              <span>Emissão e prévia</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "salvos"}
              onClick={() => setActiveTab("salvos")}
              className={cn(
                "pressable inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors duration-150",
                activeTab === "salvos"
                  ? "text-[var(--text-primary)]"
                  : "text-[var(--text-tertiary)] hover:text-[var(--text-primary)]"
              )}
              style={
                activeTab === "salvos"
                  ? {
                      backgroundColor: "var(--segment-active-bg)",
                      boxShadow: "var(--segment-active-shadow)",
                    }
                  : undefined
              }
            >
              <Archive className="size-3.5" strokeWidth={1.75} />
              <span>Salvos</span>
              <span className="font-mono-tabular text-[10px] text-[var(--text-tertiary)]">
                {formatNumber(savedTotal)}
              </span>
            </button>
          </div>

          <SyncButton compact className="hidden lg:inline-flex" />
        </div>
      </div>

      {activeTab === "gerar" ? (
        <div className="space-y-5">
          {/* Full-width Horizontal Report Parameter Toolbar — ZERO awkward floating box or void */}
          <div className="flex flex-wrap items-center gap-2.5 border-y border-[var(--border-subtle)] py-3.5">
            <PeriodFilter value={period} onChange={setPeriod} />

            <div className="w-full sm:w-[190px]">
              <CustomSelect
                value={categoria}
                onChange={(v) => {
                  setCategoria(v as ReportCategory);
                  setFiltroId("");
                }}
                options={CATEGORY_OPTIONS}
                ariaLabel="Categoria do relatório"
              />
            </div>

            {categoria !== "geral" && (
              <div className="w-full sm:w-[230px]">
                <CustomSelect
                  value={filtroId}
                  onChange={setFiltroId}
                  options={filtroOptions}
                  searchable={categoria === "piloto" || filtroOptions.length > 6}
                  placeholder={filtroLabelByCategory[categoria]}
                  ariaLabel={filtroLabelByCategory[categoria]}
                  disabled={filtroOptions.length === 0}
                />
              </div>
            )}

            <button
              type="button"
              disabled={generating}
              onClick={() => void handleGenerate()}
              className="pressable inline-flex h-[34px] items-center justify-center gap-1.5 rounded-lg bg-[var(--btn-primary-bg)] px-3.5 text-xs font-semibold text-[var(--btn-primary-text)] hover:bg-[var(--btn-primary-hover)] disabled:cursor-wait disabled:opacity-60"
            >
              {generating ? (
                <>
                  <Loader2 className="size-3.5 animate-spin" />
                  <span>Gerando...</span>
                </>
              ) : (
                <>
                  <FileText className="size-3.5" />
                  <span>Gerar relatório</span>
                </>
              )}
            </button>

            {report && !generating && (
              <div className="ml-auto flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSaveTitle(activeTitle || report.titulo_sugerido);
                    setSaveBarOpen((prev) => !prev);
                  }}
                  className="pressable inline-flex h-[34px] items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-muted)] px-3 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-default)] hover:bg-[var(--bg-hover)]"
                >
                  <Bookmark className="size-3.5 text-[var(--text-tertiary)]" />
                  <span>Salvar</span>
                </button>
                <button
                  type="button"
                  disabled={exportingPng}
                  onClick={() => void handleExportPng()}
                  className="pressable inline-flex h-[34px] items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-muted)] px-3 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-default)] hover:bg-[var(--bg-hover)] disabled:opacity-50"
                >
                  {exportingPng ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <Download className="size-3.5 text-[var(--text-tertiary)]" />
                  )}
                  <span>Exportar PNG</span>
                </button>
                <button
                  type="button"
                  disabled={exportingPdf}
                  onClick={() => void handleExportPdf()}
                  className="pressable inline-flex h-[34px] items-center gap-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-elevated)] px-3 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)] disabled:opacity-50"
                >
                  {exportingPdf ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <FileDown className="size-3.5 text-[var(--text-secondary)]" />
                  )}
                  <span>Exportar PDF</span>
                </button>
              </div>
            )}
          </div>

          {/* Inline Save Title Bar */}
          {saveBarOpen && report && (
            <div className="animate-popover flex flex-col gap-3 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 sm:flex-row sm:items-end">
              <div className="flex-1">
                <label
                  htmlFor="save-report-title"
                  className="mb-1.5 block text-[11px] font-medium text-[var(--text-tertiary)]"
                >
                  Nome do relatório para arquivamento
                </label>
                <input
                  id="save-report-title"
                  type="text"
                  value={saveTitle}
                  onChange={(e) => setSaveTitle(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void handleSaveReport();
                  }}
                  placeholder={report.titulo_sugerido}
                  className="h-[34px] w-full rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 text-[13px] text-[var(--text-primary)] focus:border-[var(--border-strong)] focus:outline-none"
                />
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveReport()}
                  className="pressable inline-flex h-[34px] items-center gap-1.5 rounded-lg bg-[var(--btn-primary-bg)] px-3.5 text-xs font-semibold text-[var(--btn-primary-text)] hover:bg-[var(--btn-primary-hover)] disabled:opacity-50"
                >
                  {saving ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <Check className="size-3.5" />
                  )}
                  <span>{saving ? "Salvando..." : "Confirmar"}</span>
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setSaveBarOpen(false)}
                  aria-label="Cancelar salvamento"
                  className="pressable flex size-[34px] items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-muted)] text-[var(--text-tertiary)] hover:text-[var(--text-primary)]"
                >
                  <X className="size-4" />
                </button>
              </div>
            </div>
          )}

          {/* Document Preview Bar + Paper Style Switcher */}
          {report && !generating && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-tertiary)]">
              <div className="flex items-center gap-2">
                <span>Prévia do documento oficial (A4 vetorial)</span>
                {loadedFromSavedTitle && (
                  <>
                    <span>·</span>
                    <Badge variant="outline">Arquivo salvo</Badge>
                  </>
                )}
              </div>

              <div
                role="group"
                aria-label="Estilo do documento"
                className="inline-flex items-center gap-0.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-0.5"
              >
                <button
                  type="button"
                  onClick={() => setDocTheme("light")}
                  aria-pressed={docTheme === "light"}
                  className={cn(
                    "pressable inline-flex h-6 items-center gap-1.5 rounded-md px-2.5 text-[11px] font-medium transition-colors duration-150",
                    docTheme === "light"
                      ? "text-[var(--text-primary)]"
                      : "text-[var(--text-tertiary)] hover:text-[var(--text-primary)]"
                  )}
                  style={
                    docTheme === "light"
                      ? {
                          backgroundColor: "var(--segment-active-bg)",
                          boxShadow: "var(--segment-active-shadow)",
                        }
                      : undefined
                  }
                >
                  <Sun className="size-3" strokeWidth={1.75} />
                  <span>Papel A4</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDocTheme("dark")}
                  aria-pressed={docTheme === "dark"}
                  className={cn(
                    "pressable inline-flex h-6 items-center gap-1.5 rounded-md px-2.5 text-[11px] font-medium transition-colors duration-150",
                    docTheme === "dark"
                      ? "text-[var(--text-primary)]"
                      : "text-[var(--text-tertiary)] hover:text-[var(--text-primary)]"
                  )}
                  style={
                    docTheme === "dark"
                      ? {
                          backgroundColor: "var(--segment-active-bg)",
                          boxShadow: "var(--segment-active-shadow)",
                        }
                      : undefined
                  }
                >
                  <Moon className="size-3" strokeWidth={1.75} />
                  <span>Tático escuro</span>
                </button>
              </div>
            </div>
          )}

          {/* Editorial A4 Sheet Preview Stage */}
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-4 sm:p-6 lg:p-8">
            {generating ? (
              <div className="mx-auto max-w-[820px] space-y-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-8">
                <div className="flex items-center gap-4">
                  <Skeleton className="size-16 rounded-lg" />
                  <div className="flex-1 space-y-2">
                    <Skeleton className="h-3 w-48" />
                    <Skeleton className="h-6 w-80" />
                    <Skeleton className="h-4 w-64" />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <Skeleton className="h-20 rounded-lg" />
                  <Skeleton className="h-20 rounded-lg" />
                  <Skeleton className="h-20 rounded-lg" />
                  <Skeleton className="h-20 rounded-lg" />
                </div>
                <Skeleton className="h-36 w-full rounded-lg" />
                <Skeleton className="h-56 w-full rounded-lg" />
              </div>
            ) : genError ? (
              <EmptyState
                icon={<FileText className="size-4" />}
                title="Não foi possível gerar o relatório"
                description={genError}
                action={
                  <button
                    type="button"
                    onClick={() => void handleGenerate()}
                    className="pressable h-8 rounded-lg bg-[var(--btn-primary-bg)] px-3.5 text-xs font-semibold text-[var(--btn-primary-text)]"
                  >
                    Tentar novamente
                  </button>
                }
              />
            ) : report ? (
              <OfficialReportDocument
                ref={reportRef}
                report={report}
                customTitle={saveBarOpen && saveTitle.trim() ? saveTitle : activeTitle}
                docTheme={docTheme}
              />
            ) : (
              <EmptyState
                icon={<FileText className="size-4" />}
                title="Configure os filtros e gere o documento"
                description="O relatório oficial aparecerá aqui pronto para exportação em PNG, PDF ou arquivamento."
              />
            )}
          </div>
        </div>
      ) : (
        /* Saved Reports Tab — inline search on canvas + unified hairline list */
        <div className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <SearchInput
              value={savedQuery}
              onChange={setSavedQuery}
              placeholder="Pesquisar relatórios salvos por título, categoria ou período..."
              className="w-full sm:max-w-md"
            />
            <span className="font-mono-tabular text-xs text-[var(--text-tertiary)]">
              {formatNumber(savedTotal)}{" "}
              {savedTotal === 1 ? "relatório arquivado" : "relatórios arquivados"}
            </span>
          </div>

          {loadingSaved ? (
            <div className="overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] divide-y divide-[var(--border-subtle)]">
              <div className="p-4"><Skeleton className="h-12 w-full" /></div>
              <div className="p-4"><Skeleton className="h-12 w-full" /></div>
              <div className="p-4"><Skeleton className="h-12 w-full" /></div>
            </div>
          ) : savedReports.length === 0 ? (
            <EmptyState
              icon={<Archive className="size-4" />}
              title={
                savedQuery.trim()
                  ? "Nenhum relatório salvo encontrado"
                  : "Arquivo de relatórios vazio"
              }
              description={
                savedQuery.trim()
                  ? `Nenhum documento corresponde à busca "${savedQuery.trim()}".`
                  : "Gere um relatório na aba de emissão e clique em salvar para mantê-lo acessível para consulta e re-exportação."
              }
              action={
                savedQuery.trim() ? (
                  <button
                    type="button"
                    onClick={() => setSavedQuery("")}
                    className="pressable h-8 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-muted)] px-3 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                  >
                    Limpar busca
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setActiveTab("gerar")}
                    className="pressable h-8 rounded-lg bg-[var(--btn-primary-bg)] px-3.5 text-xs font-semibold text-[var(--btn-primary-text)]"
                  >
                    Emitir novo relatório
                  </button>
                )
              }
            />
          ) : (
            <div className="divide-y divide-[var(--border-subtle)] overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
              {savedReports.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-col gap-3 px-5 py-4 transition-colors duration-100 hover:bg-[var(--bg-hover)] sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="truncate text-sm font-medium text-[var(--text-primary)]">
                        {item.titulo}
                      </h3>
                      <Badge variant="default">{getCategoryLabel(item.categoria)}</Badge>
                      {item.filtro_label && (
                        <Badge variant="outline">{item.filtro_label}</Badge>
                      )}
                    </div>
                    <div className="font-mono-tabular mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[var(--text-tertiary)]">
                      <span>Período: {item.periodo_label}</span>
                      {item.total_apreensoes !== undefined && (
                        <span>{formatNumber(item.total_apreensoes)} apreensões</span>
                      )}
                      {item.total_pilotos !== undefined && (
                        <span>{formatNumber(item.total_pilotos)} pilotos</span>
                      )}
                      {item.criado_em_brt && <span>Salvo em {item.criado_em_brt}</span>}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      disabled={openingSavedId === item.id}
                      onClick={() => void handleOpenSavedReport(item)}
                      className="pressable inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-muted)] px-3 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-default)] hover:bg-[var(--bg-hover)] disabled:opacity-50"
                    >
                      {openingSavedId === item.id ? (
                        <Loader2 className="size-3.5 animate-spin" />
                      ) : (
                        <FolderOpen className="size-3.5 text-[var(--text-tertiary)]" />
                      )}
                      <span>Abrir na prévia</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setDeleteTarget(item)}
                      aria-label={`Excluir relatório ${item.titulo}`}
                      className="pressable inline-flex size-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-muted)] text-[var(--text-tertiary)] hover:border-[var(--status-danger-border)] hover:text-[var(--status-danger-text)]"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Custom Editorial Confirm Dialog for Deletion */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Excluir relatório salvo?"
        description={
          deleteTarget
            ? `O documento "${deleteTarget.titulo}" será removido permanentemente do arquivo. Esta ação não altera os boletins ou o histórico operacional.`
            : ""
        }
        confirmLabel="Excluir relatório"
        cancelLabel="Cancelar"
        destructive
        loading={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
