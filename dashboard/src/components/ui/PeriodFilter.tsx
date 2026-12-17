import { useEffect, useMemo, useRef, useState } from "react";
import { Calendar, ChevronLeft, ChevronRight, X } from "lucide-react";
import { cn } from "../../lib/cn";
import { formatIsoToBrDate } from "../../lib/format";
import type { PeriodFilterValue, PeriodType } from "../../types/api";

interface PeriodFilterProps {
  value: PeriodFilterValue;
  onChange: (next: PeriodFilterValue) => void;
  className?: string;
}

const PRESETS: { id: Exclude<PeriodType, "custom">; label: string }[] = [
  { id: "24h", label: "24h" },
  { id: "7d", label: "7 dias" },
  { id: "30d", label: "30 dias" },
  { id: "all", label: "Tudo" },
];

const WEEKDAYS = ["D", "S", "T", "Q", "Q", "S", "S"];
const MONTHS = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];

function toIsoDate(year: number, month: number, day: number): string {
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function getTodayIso(): string {
  const now = new Date();
  return toIsoDate(now.getFullYear(), now.getMonth(), now.getDate());
}

function parseIsoParts(iso?: string): { year: number; month: number } {
  if (iso && /^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    const [y, m] = iso.split("-").map(Number);
    return { year: y, month: m - 1 };
  }
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() };
}

export function PeriodFilter({ value, onChange, className }: PeriodFilterProps) {
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [draftStart, setDraftStart] = useState<string>(value.inicio || "");
  const [draftEnd, setDraftEnd] = useState<string>(value.fim || "");
  const initialView = parseIsoParts(value.inicio || value.fim);
  const [viewYear, setViewYear] = useState(initialView.year);
  const [viewMonth, setViewMonth] = useState(initialView.month);

  const containerRef = useRef<HTMLDivElement>(null);
  const todayIso = useMemo(() => getTodayIso(), []);

  useEffect(() => {
    if (!popoverOpen) return;
    function handleOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setPopoverOpen(false);
      }
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") setPopoverOpen(false);
    }
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [popoverOpen]);

  function openCustomPopover() {
    setDraftStart(value.inicio || "");
    setDraftEnd(value.fim || "");
    const parts = parseIsoParts(value.inicio || value.fim);
    setViewYear(parts.year);
    setViewMonth(parts.month);
    setPopoverOpen((prev) => !prev);
  }

  function prevMonth() {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  }

  function nextMonth() {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  }

  const calendarDays = useMemo(() => {
    const firstWeekday = new Date(viewYear, viewMonth, 1).getDay();
    const totalDays = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: (string | null)[] = [];
    for (let i = 0; i < firstWeekday; i++) cells.push(null);
    for (let d = 1; d <= totalDays; d++) {
      cells.push(toIsoDate(viewYear, viewMonth, d));
    }
    return cells;
  }, [viewYear, viewMonth]);

  function handleDayClick(iso: string) {
    if (!draftStart || (draftStart && draftEnd)) {
      setDraftStart(iso);
      setDraftEnd("");
    } else {
      if (iso < draftStart) {
        setDraftEnd(draftStart);
        setDraftStart(iso);
      } else {
        setDraftEnd(iso);
      }
    }
  }

  function handleApply() {
    if (!draftStart) return;
    const end = draftEnd || draftStart;
    onChange({
      periodo: "custom",
      inicio: draftStart,
      fim: end,
    });
    setPopoverOpen(false);
  }

  function handleQuickDays(daysBack: number) {
    const end = new Date();
    const start = new Date();
    start.setDate(end.getDate() - daysBack);
    const startIso = toIsoDate(start.getFullYear(), start.getMonth(), start.getDate());
    const endIso = toIsoDate(end.getFullYear(), end.getMonth(), end.getDate());
    setDraftStart(startIso);
    setDraftEnd(endIso);
  }

  const customLabel =
    value.periodo === "custom" && value.inicio
      ? value.fim && value.fim !== value.inicio
        ? `${formatIsoToBrDate(value.inicio)} – ${formatIsoToBrDate(value.fim)}`
        : formatIsoToBrDate(value.inicio)
      : "Período";

  const isCustomActive = value.periodo === "custom" || popoverOpen;

  return (
    <div ref={containerRef} className={cn("relative inline-flex flex-wrap items-center", className)}>
      <div
        role="group"
        aria-label="Selecionar período"
        className="inline-flex flex-wrap items-center gap-0.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-0.5"
      >
        {PRESETS.map((preset) => {
          const active = value.periodo === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => {
                setPopoverOpen(false);
                onChange({ periodo: preset.id });
              }}
              className={cn(
                "pressable h-7 rounded-md px-2.5 text-xs font-medium transition-colors duration-150",
                active
                  ? "text-[var(--text-primary)]"
                  : "text-[var(--text-tertiary)] hover:text-[var(--text-primary)]"
              )}
              style={
                active
                  ? {
                      backgroundColor: "var(--segment-active-bg)",
                      boxShadow: "var(--segment-active-shadow)",
                    }
                  : undefined
              }
            >
              {preset.label}
            </button>
          );
        })}

        <button
          type="button"
          onClick={openCustomPopover}
          aria-expanded={popoverOpen}
          className={cn(
            "pressable inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors duration-150",
            isCustomActive
              ? "text-[var(--text-primary)]"
              : "text-[var(--text-tertiary)] hover:text-[var(--text-primary)]"
          )}
          style={
            isCustomActive
              ? {
                  backgroundColor: "var(--segment-active-bg)",
                  boxShadow: "var(--segment-active-shadow)",
                }
              : undefined
          }
        >
          <Calendar className="size-3.5" strokeWidth={1.75} />
          <span className={cn(value.periodo === "custom" && "font-mono-tabular text-[11px]")}>
            {customLabel}
          </span>
        </button>
      </div>

      {popoverOpen && (
        <div
          className="animate-popover absolute right-0 top-full z-40 mt-2 w-[292px] origin-top-right rounded-xl border border-[var(--border-default)] bg-[var(--bg-popover)] p-3.5"
          style={{ boxShadow: "var(--shadow-popover)" }}
        >
          <div className="mb-3 flex items-center justify-between">
            <span className="text-xs font-medium text-[var(--text-secondary)]">
              Intervalo personalizado
            </span>
            <button
              type="button"
              onClick={() => setPopoverOpen(false)}
              aria-label="Fechar calendário"
              className="rounded-md p-1 text-[var(--text-tertiary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <X className="size-3.5" />
            </button>
          </div>

          {/* Selected range summary */}
          <div className="mb-3 grid grid-cols-2 gap-2">
            <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-muted)] px-2.5 py-1.5">
              <div className="text-[10px] font-medium text-[var(--text-tertiary)]">Início</div>
              <div className="font-mono-tabular mt-0.5 text-xs text-[var(--text-primary)]">
                {draftStart ? formatIsoToBrDate(draftStart) : "—"}
              </div>
            </div>
            <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-muted)] px-2.5 py-1.5">
              <div className="text-[10px] font-medium text-[var(--text-tertiary)]">Fim</div>
              <div className="font-mono-tabular mt-0.5 text-xs text-[var(--text-primary)]">
                {draftEnd
                  ? formatIsoToBrDate(draftEnd)
                  : draftStart
                    ? formatIsoToBrDate(draftStart)
                    : "—"}
              </div>
            </div>
          </div>

          {/* Month nav */}
          <div className="mb-2 flex items-center justify-between">
            <button
              type="button"
              onClick={prevMonth}
              aria-label="Mês anterior"
              className="pressable flex size-7 items-center justify-center rounded-md border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <ChevronLeft className="size-4" />
            </button>
            <span className="text-xs font-medium text-[var(--text-primary)]">
              {MONTHS[viewMonth]} {viewYear}
            </span>
            <button
              type="button"
              onClick={nextMonth}
              aria-label="Próximo mês"
              className="pressable flex size-7 items-center justify-center rounded-md border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <ChevronRight className="size-4" />
            </button>
          </div>

          {/* Weekday labels */}
          <div className="mb-1 grid grid-cols-7 gap-0.5 text-center">
            {WEEKDAYS.map((wd, idx) => (
              <div
                key={`${wd}-${idx}`}
                className="py-1 text-[10px] font-medium text-[var(--text-tertiary)]"
              >
                {wd}
              </div>
            ))}
          </div>

          {/* Days grid */}
          <div className="grid grid-cols-7 gap-0.5">
            {calendarDays.map((iso, idx) => {
              if (!iso) return <div key={`empty-${idx}`} className="h-8" />;
              const dayNum = Number(iso.slice(8, 10));
              const isStart = iso === draftStart;
              const isEnd = iso === draftEnd || (isStart && !draftEnd);
              const inRange =
                Boolean(draftStart && draftEnd) && iso > draftStart && iso < draftEnd;
              const isToday = iso === todayIso;

              return (
                <button
                  key={iso}
                  type="button"
                  onClick={() => handleDayClick(iso)}
                  className={cn(
                    "font-mono-tabular flex h-8 items-center justify-center rounded-md text-xs transition-colors duration-100",
                    isStart || isEnd
                      ? "bg-[var(--btn-primary-bg)] font-semibold text-[var(--btn-primary-text)]"
                      : inRange
                        ? "bg-[var(--bg-active)] text-[var(--text-primary)]"
                        : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]",
                    isToday && !isStart && !isEnd && "ring-1 ring-inset ring-[var(--border-strong)]"
                  )}
                >
                  {dayNum}
                </button>
              );
            })}
          </div>

          {/* Quick shortcuts */}
          <div className="mt-3 flex flex-wrap gap-1.5 border-t border-[var(--border-subtle)] pt-2.5">
            <button
              type="button"
              onClick={() => handleQuickDays(0)}
              className="rounded-md bg-[var(--bg-muted)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              Hoje
            </button>
            <button
              type="button"
              onClick={() => handleQuickDays(13)}
              className="rounded-md bg-[var(--bg-muted)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              14 dias
            </button>
            <button
              type="button"
              onClick={() => handleQuickDays(89)}
              className="rounded-md bg-[var(--bg-muted)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              90 dias
            </button>
          </div>

          {/* Footer actions */}
          <div className="mt-3 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                setDraftStart("");
                setDraftEnd("");
              }}
              className="text-xs text-[var(--text-tertiary)] hover:text-[var(--text-primary)]"
            >
              Limpar
            </button>
            <button
              type="button"
              disabled={!draftStart}
              onClick={handleApply}
              className="pressable h-8 rounded-md bg-[var(--btn-primary-bg)] px-3 text-xs font-medium text-[var(--btn-primary-text)] hover:bg-[var(--btn-primary-hover)] disabled:cursor-not-allowed disabled:opacity-40"
            >
              Aplicar período
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
