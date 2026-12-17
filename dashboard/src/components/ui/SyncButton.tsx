import { RefreshCw } from "lucide-react";
import { cn } from "../../lib/cn";
import { useMeta } from "../../context/MetaContext";

interface SyncButtonProps {
  compact?: boolean;
  className?: string;
}

export function SyncButton({ compact = false, className }: SyncButtonProps) {
  const { syncing, syncDiscord } = useMeta();

  return (
    <button
      type="button"
      onClick={() => void syncDiscord()}
      disabled={syncing}
      title="Sincronizar efetivo e cargos com o Discord"
      className={cn(
        "pressable inline-flex h-[34px] shrink-0 items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-muted)] px-3 text-xs font-medium text-[var(--text-secondary)] hover:border-[var(--border-default)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] disabled:cursor-wait disabled:opacity-60",
        compact && "h-8 px-2.5",
        className
      )}
    >
      <RefreshCw
        className={cn("size-3.5 text-[var(--text-tertiary)]", syncing && "animate-spin")}
        strokeWidth={1.75}
      />
      <span>{syncing ? "Sincronizando..." : compact ? "Sincronizar" : "Sincronizar Discord"}</span>
    </button>
  );
}
