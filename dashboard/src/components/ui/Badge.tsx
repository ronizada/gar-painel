import type { ReactNode } from "react";
import { cn } from "../../lib/cn";

type BadgeVariant = "default" | "outline" | "active" | "danger" | "warning" | "mono";

interface BadgeProps {
  children: ReactNode;
  variant?: BadgeVariant;
  className?: string;
}

export function Badge({ children, variant = "default", className }: BadgeProps) {
  if (variant === "active") {
    return (
      <span
        className={cn(
          "inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-medium",
          className
        )}
        style={{
          backgroundColor: "var(--status-active-bg)",
          color: "var(--status-active-text)",
          borderColor: "var(--status-active-border)",
        }}
      >
        {children}
      </span>
    );
  }

  if (variant === "danger") {
    return (
      <span
        className={cn(
          "inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-medium",
          className
        )}
        style={{
          backgroundColor: "var(--status-danger-bg)",
          color: "var(--status-danger-text)",
          borderColor: "var(--status-danger-border)",
        }}
      >
        {children}
      </span>
    );
  }

  if (variant === "warning") {
    return (
      <span
        className={cn(
          "inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-medium",
          className
        )}
        style={{
          backgroundColor: "var(--status-warning-bg)",
          color: "var(--status-warning-text)",
          borderColor: "var(--status-warning-border)",
        }}
      >
        {children}
      </span>
    );
  }

  if (variant === "mono") {
    return (
      <span
        className={cn(
          "font-mono-tabular inline-flex items-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-muted)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--text-primary)]",
          className
        )}
      >
        {children}
      </span>
    );
  }

  if (variant === "outline") {
    return (
      <span
        className={cn(
          "inline-flex items-center rounded-md border border-[var(--border-default)] bg-transparent px-1.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]",
          className
        )}
      >
        {children}
      </span>
    );
  }

  return (
    <span
      className={cn(
        "inline-flex items-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-muted)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]",
        className
      )}
    >
      {children}
    </span>
  );
}
