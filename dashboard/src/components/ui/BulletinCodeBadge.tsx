import { cn } from "../../lib/cn";
import { getPrimaryCrimeColor } from "../../lib/crimeColor";

interface BulletinCodeBadgeProps {
  codigo: string;
  qrus?: string[];
  status?: "ativa" | "anulada";
  /** "default" for hairline list/table surfaces; "overlay" for dark photo/banner cards */
  surface?: "default" | "overlay";
  className?: string;
}

/**
 * Bulletin code badge (#0010) subtly tinted by the primary crime (QRU) color,
 * matching the exact tone assigned in Análise operacional.
 */
export function BulletinCodeBadge({
  codigo,
  qrus,
  status = "ativa",
  surface = "default",
  className,
}: BulletinCodeBadgeProps) {
  const isAnulada = status === "anulada";
  const primaryCrime = qrus && qrus.length > 0 ? qrus[0] : null;
  const accentColor = isAnulada
    ? "var(--status-danger-text)"
    : getPrimaryCrimeColor(qrus);

  const tooltip = isAnulada
    ? `${codigo} · Boletim anulado`
    : primaryCrime
      ? `${codigo} · ${primaryCrime}`
      : codigo;

  if (surface === "overlay") {
    return (
      <span
        title={tooltip}
        className={cn(
          "font-mono-tabular inline-flex items-center gap-1.5 rounded-md border bg-black/75 px-2 py-0.5 text-[11px] font-medium text-white backdrop-blur-sm",
          className
        )}
        style={{
          borderColor: `color-mix(in srgb, ${accentColor} 52%, rgba(255, 255, 255, 0.14))`,
        }}
      >
        <span
          className="inline-block size-1.5 shrink-0 rounded-full"
          style={{ backgroundColor: accentColor }}
        />
        <span>{codigo}</span>
      </span>
    );
  }

  return (
    <span
      title={tooltip}
      className={cn(
        "font-mono-tabular inline-flex shrink-0 items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-medium",
        className
      )}
      style={{
        backgroundColor: isAnulada
          ? "var(--status-danger-bg)"
          : `color-mix(in srgb, ${accentColor} 12%, transparent)`,
        borderColor: isAnulada
          ? "var(--status-danger-border)"
          : `color-mix(in srgb, ${accentColor} 32%, transparent)`,
        color: isAnulada
          ? "var(--status-danger-text)"
          : `color-mix(in srgb, ${accentColor} 88%, var(--text-primary))`,
      }}
    >
      <span
        className="inline-block size-1.5 shrink-0 rounded-full"
        style={{ backgroundColor: accentColor }}
      />
      <span>{codigo}</span>
    </span>
  );
}
