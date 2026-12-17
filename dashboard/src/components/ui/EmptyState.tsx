import type { ReactNode } from "react";
import { cn } from "../../lib/cn";

interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}

export function EmptyState({ icon, title, description, action, className }: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-xl border border-dashed border-[var(--border-default)] bg-transparent px-6 py-11 text-center",
        className
      )}
    >
      {icon && (
        <div className="mb-3 flex size-9 items-center justify-center rounded-lg bg-[var(--bg-muted)] text-[var(--text-tertiary)]">
          {icon}
        </div>
      )}
      <h3 className="text-sm font-medium text-[var(--text-primary)] text-balance">
        {title}
      </h3>
      {description && (
        <p className="mt-1 max-w-sm text-xs leading-relaxed text-[var(--text-tertiary)] text-pretty">
          {description}
        </p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
