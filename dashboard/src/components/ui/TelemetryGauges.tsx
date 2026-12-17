import { useState, type ReactNode } from "react";
import { cn } from "../../lib/cn";
import { formatNumber } from "../../lib/format";

interface RadialTickGaugeProps {
  percent: number;
  valueLabel: string;
  title: string;
  subtitle?: string;
  icon?: ReactNode;
  ticks?: number;
  className?: string;
}

export function getActivityToneColor(percent: number): {
  stroke: string;
  badgeBg: string;
} {
  if (percent >= 70) {
    return { stroke: "var(--status-active-text)", badgeBg: "var(--status-active-bg)" };
  }
  if (percent >= 35) {
    return { stroke: "var(--status-warning-text)", badgeBg: "var(--status-warning-bg)" };
  }
  if (percent > 0) {
    return { stroke: "var(--status-danger-text)", badgeBg: "var(--status-danger-bg)" };
  }
  return { stroke: "var(--gauge-active)", badgeBg: "var(--bg-muted)" };
}

/**
 * Ref 2 Signature Radial Tick Gauge — pure deterministic SVG.
 * Renders a 264-degree open-bottom arc of precision ticks with semantic tactical color.
 */
export function RadialTickGauge({
  percent,
  valueLabel,
  title,
  subtitle,
  icon,
  ticks = 44,
  className,
}: RadialTickGaugeProps) {
  const clamped = Math.max(0, Math.min(100, percent));
  const activeCount = clamped > 0 ? Math.max(1, Math.round((clamped / 100) * ticks)) : 0;
  const tone = getActivityToneColor(clamped);

  const cx = 110;
  const cy = 108;
  const innerR = 72;
  const outerR = 92;
  const startAngleDeg = -222;
  const sweepDeg = 264;

  const tickElements = Array.from({ length: ticks }, (_, idx) => {
    const t = ticks > 1 ? idx / (ticks - 1) : 0;
    const angleDeg = startAngleDeg + t * sweepDeg;
    const rad = (angleDeg * Math.PI) / 180;
    const x1 = cx + innerR * Math.cos(rad);
    const y1 = cy + innerR * Math.sin(rad);
    const x2 = cx + outerR * Math.cos(rad);
    const y2 = cy + outerR * Math.sin(rad);
    const isActive = idx < activeCount;

    // Subtle tonal ramp across active ticks for high-craft optical depth
    const activeOpacity = isActive ? 0.5 + 0.5 * (activeCount > 1 ? idx / (activeCount - 1) : 1) : 1;

    return (
      <line
        key={idx}
        x1={x1.toFixed(2)}
        y1={y1.toFixed(2)}
        x2={x2.toFixed(2)}
        y2={y2.toFixed(2)}
        stroke={isActive ? tone.stroke : "var(--gauge-track)"}
        strokeOpacity={activeOpacity}
        strokeWidth={3.2}
        strokeLinecap="round"
        style={{ transition: "stroke 200ms var(--ease-out), stroke-opacity 200ms var(--ease-out)" }}
      />
    );
  });

  return (
    <div className={cn("relative mx-auto flex w-full max-w-[232px] flex-col items-center", className)}>
      <svg
        viewBox="0 0 220 184"
        className="h-auto w-full select-none"
        role="img"
        aria-label={`${title}: ${valueLabel}`}
      >
        {tickElements}
      </svg>

      {/* Center Telemetry Readout */}
      <div className="pointer-events-none absolute inset-x-0 top-[46px] flex flex-col items-center text-center">
        {icon && (
          <div
            className="mb-2 flex size-8 items-center justify-center rounded-full"
            style={{ backgroundColor: tone.badgeBg, color: tone.stroke }}
          >
            {icon}
          </div>
        )}
        <span className="text-[11px] font-medium text-[var(--text-tertiary)]">{title}</span>
        <span className="font-mono-tabular mt-0.5 text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
          {valueLabel}
        </span>
        {subtitle && (
          <span className="font-mono-tabular mt-0.5 text-[11px] text-[var(--text-tertiary)]">
            {subtitle}
          </span>
        )}
      </div>
    </div>
  );
}

export interface TickSegment {
  label: string;
  value: number;
}

interface HorizontalTickMeterProps {
  segments: TickSegment[];
  totalTicks?: number;
  className?: string;
}

export const TACTICAL_TIER_COLORS = [
  "var(--tier-1)",
  "var(--tier-2)",
  "var(--tier-3)",
  "var(--tier-4)",
  "var(--tier-5)",
  "var(--tier-6)",
  "var(--tier-7)",
  "var(--tier-8)",
];

const TIER_VARS = TACTICAL_TIER_COLORS;

/**
 * Precision Horizontal Hair-Tick Meter with muted tactical tier palette.
 * Renders fixed-width vertical hair-ticks grouped by cargo with clear cluster gaps,
 * hover highlight synced between the tick strip and the unified cargo ledger below.
 */
export function HorizontalTickMeter({
  segments,
  totalTicks = 48,
  className,
}: HorizontalTickMeterProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const positive = segments.filter((s) => s.value > 0);
  const total = positive.reduce((sum, s) => sum + s.value, 0);

  if (total <= 0) {
    return (
      <div className={cn("flex h-5 w-full items-end justify-between", className)}>
        {Array.from({ length: totalTicks }, (_, i) => (
          <span
            key={i}
            className="h-4 w-[2.5px] shrink-0 rounded-[1px]"
            style={{ backgroundColor: "var(--gauge-track)" }}
          />
        ))}
      </div>
    );
  }

  // Up to 8 official GAR tiers with distinct tones, collapsing any extra into "Outros"
  const primary = positive.slice(0, 8);
  const overflowValue = positive.slice(8).reduce((sum, s) => sum + s.value, 0);
  const displaySegments =
    overflowValue > 0 ? [...primary, { label: "Outros", value: overflowValue }] : primary;

  // Largest-remainder proportional allocation guaranteeing >= 2 ticks per active cluster
  const minTicksPerSeg = displaySegments.length > 1 ? 2 : totalTicks;
  const remainingPool = Math.max(0, totalTicks - displaySegments.length * minTicksPerSeg);
  const rawExtras = displaySegments.map((seg) => (seg.value / total) * remainingPool);
  const floorExtras = rawExtras.map((v) => Math.floor(v));
  let leftover = remainingPool - floorExtras.reduce((a, b) => a + b, 0);
  const remainders = rawExtras
    .map((v, i) => ({ i, rem: v - floorExtras[i] }))
    .sort((a, b) => b.rem - a.rem);
  for (let k = 0; k < leftover && k < remainders.length; k++) {
    floorExtras[remainders[k].i] += 1;
  }

  const allocated = displaySegments.map((seg, idx) => {
    const color = idx < TIER_VARS.length ? TIER_VARS[idx] : "var(--gauge-track)";
    const pct = Math.round((seg.value / total) * 100);
    return {
      ...seg,
      color,
      pct,
      ticks: minTicksPerSeg + floorExtras[idx],
    };
  });

  const leader = allocated.reduce((best, curr) => (curr.value > best.value ? curr : best), allocated[0]);
  const activeItem = hoveredIdx !== null ? allocated[hoveredIdx] : leader;

  return (
    <div className={cn("space-y-3", className)}>
      {/* Precision Hair-Tick Strip */}
      <div
        className="flex h-6 w-full items-end gap-2"
        role="group"
        aria-label="Distribuição proporcional por cargo interno"
        onMouseLeave={() => setHoveredIdx(null)}
      >
        {allocated.map((seg, segIdx) => {
          const isHovered = hoveredIdx === segIdx;
          const isDimmed = hoveredIdx !== null && hoveredIdx !== segIdx;
          return (
            <div
              key={seg.label}
              onMouseEnter={() => setHoveredIdx(segIdx)}
              title={`${seg.label}: ${formatNumber(seg.value)} (${seg.pct}%)`}
              className="flex h-full cursor-default items-end justify-between"
              style={{
                flexGrow: seg.ticks,
                flexBasis: 0,
                opacity: isDimmed ? 0.24 : 1,
                transition: "opacity 160ms var(--ease-out)",
              }}
            >
              {Array.from({ length: seg.ticks }, (_, tIdx) => (
                <span
                  key={tIdx}
                  className="w-[2.5px] shrink-0 origin-bottom rounded-[1px]"
                  style={{
                    height: "18px",
                    backgroundColor: seg.color,
                    transform: isHovered ? "scaleY(1.22)" : "scaleY(1)",
                    transition: "transform 160ms var(--ease-out)",
                  }}
                />
              ))}
            </div>
          );
        })}
      </div>

      {/* Live Micro-Readout */}
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <span className="inline-flex min-w-0 items-center gap-1.5 text-[var(--text-secondary)]">
          <span
            className="inline-block size-1.5 shrink-0 rounded-full"
            style={{ backgroundColor: activeItem.color }}
          />
          <span className="truncate font-medium text-[var(--text-primary)]">{activeItem.label}</span>
          <span className="text-[var(--text-tertiary)]">
            {hoveredIdx !== null ? "· selecionado" : "· maior parcela"}
          </span>
        </span>
        <span className="font-mono-tabular shrink-0 font-medium text-[var(--text-secondary)]">
          {activeItem.pct}%
        </span>
      </div>

      {/* Unified Interactive Cargo Ledger */}
      <div
        className="divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)]"
        onMouseLeave={() => setHoveredIdx(null)}
      >
        {allocated.map((seg, segIdx) => {
          const isHovered = hoveredIdx === segIdx;
          const isDimmed = hoveredIdx !== null && hoveredIdx !== segIdx;
          return (
            <div
              key={seg.label}
              onMouseEnter={() => setHoveredIdx(segIdx)}
              className="flex cursor-default items-center justify-between gap-2 py-2 text-xs"
              style={{
                opacity: isDimmed ? 0.45 : 1,
                transition: "opacity 160ms var(--ease-out)",
              }}
            >
              <span className="inline-flex min-w-0 items-center gap-2">
                <span
                  className="inline-block h-2.5 w-[3px] shrink-0 rounded-[1px]"
                  style={{
                    backgroundColor: seg.color,
                    transform: isHovered ? "scaleY(1.25)" : "scaleY(1)",
                    transition: "transform 160ms var(--ease-out)",
                  }}
                />
                <span
                  className={cn(
                    "truncate transition-colors duration-150",
                    isHovered ? "text-[var(--text-primary)]" : "text-[var(--text-secondary)]"
                  )}
                >
                  {seg.label}
                </span>
              </span>
              <span className="font-mono-tabular inline-flex shrink-0 items-baseline gap-2">
                <span className="text-[11px] text-[var(--text-tertiary)]">{seg.pct}%</span>
                <span className="min-w-[1.25rem] text-right font-medium text-[var(--text-primary)]">
                  {formatNumber(seg.value)}
                </span>
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

interface MonochromeSegmentedBarProps {
  items: { label: string; count: number; color?: string }[];
  maxSegments?: number;
  activeIndex?: number | null;
  onHoverIndex?: (idx: number | null) => void;
  className?: string;
}

/**
 * Proportional Segmented Bar using the muted tactical palette,
 * with synchronized hover highlight for the paired bar list below.
 */
export function MonochromeSegmentedBar({
  items,
  maxSegments = 6,
  activeIndex = null,
  onHoverIndex,
  className,
}: MonochromeSegmentedBarProps) {
  const positive = items.filter((i) => i.count > 0);
  const total = positive.reduce((s, i) => s + i.count, 0);
  const top = positive.slice(0, maxSegments);

  if (total === 0 || top.length === 0) return null;

  const rest = positive.slice(maxSegments).reduce((s, i) => s + i.count, 0);
  const bars: { label: string; count: number; color?: string }[] =
    rest > 0 ? [...top, { label: "Outros", count: rest }] : top;

  return (
    <div className={cn("space-y-2.5", className)} onMouseLeave={() => onHoverIndex?.(null)}>
      <div className="flex h-2 w-full items-center gap-1">
        {bars.map((bar, idx) => {
          const pct = Math.max(4, Math.round((bar.count / total) * 100));
          const isRest = rest > 0 && idx === bars.length - 1;
          const color = isRest
            ? "var(--gauge-track)"
            : (bar.color ??
                (idx < TACTICAL_TIER_COLORS.length
                  ? TACTICAL_TIER_COLORS[idx]
                  : "var(--gauge-track)"));
          const isDimmed = activeIndex !== null && activeIndex !== idx;
          return (
            <div
              key={bar.label}
              onMouseEnter={() => onHoverIndex?.(isRest ? null : idx)}
              title={`${bar.label}: ${formatNumber(bar.count)} (${pct}%)`}
              className="h-full cursor-default rounded-[3px]"
              style={{
                width: `${pct}%`,
                backgroundColor: color,
                opacity: isDimmed ? 0.28 : 1,
                transition: "opacity 160ms var(--ease-out)",
              }}
            />
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px]">
        {bars.slice(0, maxSegments).map((bar, idx) => {
          const pct = Math.round((bar.count / total) * 100);
          const isRest = rest > 0 && idx === bars.length - 1;
          const color = isRest
            ? "var(--gauge-track)"
            : (bar.color ??
                (idx < TACTICAL_TIER_COLORS.length
                  ? TACTICAL_TIER_COLORS[idx]
                  : "var(--gauge-track)"));
          const isDimmed = activeIndex !== null && activeIndex !== idx;
          return (
            <span
              key={bar.label}
              onMouseEnter={() => onHoverIndex?.(isRest ? null : idx)}
              className="inline-flex cursor-default items-center gap-1.5 text-[var(--text-secondary)]"
              style={{
                opacity: isDimmed ? 0.42 : 1,
                transition: "opacity 160ms var(--ease-out)",
              }}
            >
              <span
                className="inline-block size-1.5 rounded-full"
                style={{ backgroundColor: color }}
              />
              <span className="max-w-[140px] truncate">{bar.label}</span>
              <span className="font-mono-tabular text-[var(--text-tertiary)]">{pct}%</span>
            </span>
          );
        })}
      </div>
    </div>
  );
}
