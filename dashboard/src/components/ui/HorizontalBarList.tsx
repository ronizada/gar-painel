import { cn } from "../../lib/cn";
import { formatNumber } from "../../lib/format";
import { TACTICAL_TIER_COLORS } from "./TelemetryGauges";

export interface HorizontalBarItem {
  label: string;
  count: number;
  sublabel?: string;
  color?: string;
}

interface HorizontalBarListProps {
  items: HorizontalBarItem[];
  emptyMessage?: string;
  maxItems?: number;
  colorized?: boolean;
  activeIndex?: number | null;
  onHoverIndex?: (idx: number | null) => void;
  className?: string;
}

export function HorizontalBarList({
  items,
  emptyMessage = "Nenhum registro no período.",
  maxItems = 8,
  colorized = false,
  activeIndex = null,
  onHoverIndex,
  className,
}: HorizontalBarListProps) {
  const sliced = items.slice(0, maxItems);
  const maxVal = sliced.reduce((acc, item) => Math.max(acc, item.count), 0);
  const totalVal = items.reduce((acc, item) => acc + item.count, 0);

  if (sliced.length === 0 || totalVal === 0) {
    return (
      <div className="py-8 text-center text-xs text-[var(--text-tertiary)]">
        {emptyMessage}
      </div>
    );
  }

  return (
    <div
      className={cn("space-y-3", className)}
      onMouseLeave={() => onHoverIndex?.(null)}
    >
      {sliced.map((item, idx) => {
        const pctWidth = maxVal > 0 ? Math.max(3, Math.round((item.count / maxVal) * 100)) : 0;
        const sharePct = totalVal > 0 ? Math.round((item.count / totalVal) * 100) : 0;
        const barColor =
          item.color ??
          (colorized && idx < TACTICAL_TIER_COLORS.length
            ? TACTICAL_TIER_COLORS[idx]
            : "var(--chart-bar)");
        const isDimmed = activeIndex !== null && activeIndex !== idx;

        return (
          <div
            key={item.label}
            onMouseEnter={() => onHoverIndex?.(idx)}
            className="cursor-default space-y-1.5"
            style={{
              opacity: isDimmed ? 0.42 : 1,
              transition: "opacity 160ms var(--ease-out)",
            }}
          >
            <div className="flex items-baseline justify-between gap-3 text-xs">
              <div className="flex min-w-0 flex-1 items-center gap-2 font-medium text-[var(--text-primary)]">
                {colorized && (
                  <span
                    className="inline-block h-2.5 w-[3px] shrink-0 rounded-[1px]"
                    style={{ backgroundColor: barColor }}
                  />
                )}
                <span className="truncate">{item.label}</span>
                {item.sublabel && (
                  <span className="shrink-0 text-[11px] font-normal text-[var(--text-tertiary)]">
                    {item.sublabel}
                  </span>
                )}
              </div>
              <div className="font-mono-tabular flex shrink-0 items-baseline gap-2.5 text-xs">
                <span className="text-[11px] text-[var(--text-tertiary)]">{sharePct}%</span>
                <span className="font-medium text-[var(--text-primary)]">
                  {formatNumber(item.count)}
                </span>
              </div>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--chart-bar-track)]">
              <div
                className="h-full rounded-full"
                style={{ width: `${pctWidth}%`, backgroundColor: barColor }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
