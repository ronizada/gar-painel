import type { ReactNode } from "react";
import { cn } from "../../lib/cn";

export interface MetricItemData {
  label: string;
  value: string | number;
  sublabel?: string;
  icon?: ReactNode;
  className?: string;
}

interface MetricStripProps {
  items: MetricItemData[];
  columns?: 4 | 5;
  className?: string;
}

/**
 * Vercel / Ref 2 Unified Metric Strip — single hairline-divided panel, ZERO card-itis.
 */
export function MetricStrip({ items, columns = 4, className }: MetricStripProps) {
  return (
    <div
      className={cn(
        "overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]",
        className
      )}
    >
      <div
        className={cn(
          "-mb-px -mr-px grid grid-cols-2",
          columns === 5 ? "lg:grid-cols-5" : "lg:grid-cols-4"
        )}
      >
        {items.map((item) => (
          <div
            key={item.label}
            className={cn(
              "flex flex-col justify-between border-b border-r border-[var(--border-subtle)] px-4 py-4 sm:px-5",
              item.className
            )}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[var(--text-tertiary)]">
                {item.label}
              </span>
              {item.icon && (
                <span className="text-[var(--text-tertiary)]/75">{item.icon}</span>
              )}
            </div>
            <div className="font-mono-tabular mt-2 text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
              {item.value}
            </div>
            {item.sublabel && (
              <p className="mt-1 truncate text-[11px] text-[var(--text-tertiary)]">
                {item.sublabel}
              </p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

export function MetricStripSkeleton({ columns = 4 }: { columns?: 4 | 5 }) {
  return (
    <div className="overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
      <div
        className={cn(
          "-mb-px -mr-px grid grid-cols-2",
          columns === 5 ? "lg:grid-cols-5" : "lg:grid-cols-4"
        )}
      >
        {Array.from({ length: columns }).map((_, idx) => (
          <div
            key={idx}
            className="border-b border-r border-[var(--border-subtle)] px-4 py-4 sm:px-5"
          >
            <div className="skeleton-shimmer h-3 w-20 rounded" />
            <div className="skeleton-shimmer mt-3 h-7 w-16 rounded" />
            <div className="skeleton-shimmer mt-2 h-3 w-28 rounded" />
          </div>
        ))}
      </div>
    </div>
  );
}

/* Kept for backwards compatibility if ever referenced directly */
interface KpiCardProps {
  label: string;
  value: string | number;
  sublabel?: string;
  icon?: ReactNode;
  className?: string;
}

export function KpiCard({ label, value, sublabel, icon, className }: KpiCardProps) {
  return (
    <div
      className={cn(
        "flex flex-col justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4",
        className
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-[var(--text-tertiary)]">{label}</span>
        {icon && <span className="text-[var(--text-tertiary)]/75">{icon}</span>}
      </div>
      <div className="font-mono-tabular mt-2 text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
        {value}
      </div>
      {sublabel && (
        <p className="mt-1 truncate text-[11px] text-[var(--text-tertiary)]">{sublabel}</p>
      )}
    </div>
  );
}

export function KpiCardSkeleton() {
  return (
    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
      <div className="skeleton-shimmer h-3 w-24 rounded" />
      <div className="skeleton-shimmer mt-3 h-7 w-16 rounded" />
      <div className="skeleton-shimmer mt-2 h-3 w-32 rounded" />
    </div>
  );
}
