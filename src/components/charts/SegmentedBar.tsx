import { formatPercent, formatPeso } from "@/lib/money";
import { cn } from "@/lib/utils";

export interface Segment {
  key: string;
  label: string;
  value: number;
  color: string;
}

interface SegmentedBarProps {
  /** In a fixed order: a segment keeps its place and colour whatever the amounts are. */
  segments: Segment[];
  formatValue?: (value: number) => string;
  className?: string;
}

/**
 * Parts of one whole as a single bar, with each part's name, amount and share
 * listed beneath. Used in place of a pie or donut.
 */
export function SegmentedBar({ segments, formatValue = formatPeso, className }: SegmentedBarProps) {
  const total = segments.reduce((sum, s) => sum + Math.max(s.value, 0), 0);
  const visible = segments.filter((s) => s.value > 0);

  return (
    <div className={className}>
      <div className="flex h-4 w-full gap-0.5 overflow-hidden rounded-[4px] bg-sand" aria-hidden>
        {visible.map((s) => (
          <span
            key={s.key}
            title={`${s.label}: ${formatValue(s.value)} (${formatPercent(total > 0 ? s.value / total : 0)})`}
            className="h-full min-w-[3px] transition-[filter] hover:brightness-90"
            style={{ width: `${(s.value / total) * 100}%`, background: s.color }}
          />
        ))}
      </div>
      <ul className="mt-4 divide-y divide-line">
        {segments.map((s) => (
          <li key={s.key} className="flex items-center justify-between gap-4 py-2 text-[13px]">
            <span className="flex min-w-0 items-center gap-2 text-charcoal">
              <span aria-hidden className="inline-block size-2.5 shrink-0 rounded-[2px]" style={{ background: s.color }} />
              <span className="truncate">{s.label}</span>
            </span>
            <span className="tnum flex shrink-0 items-baseline gap-3">
              <span className={cn("font-medium", s.value === 0 ? "text-muted" : "text-charcoal")}>{formatValue(s.value)}</span>
              <span className="w-12 text-right text-muted">{total > 0 ? formatPercent(s.value / total) : "—"}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
