import * as React from "react";
import { Tooltip } from "@/components/ui/menus";
import { chartColors } from "@/lib/constants";
import { cn } from "@/lib/utils";

export interface RankedBarItem {
  key: string;
  /** The thing being measured: a dish, a category. */
  label: string;
  /** Sets the bar's length. */
  value: number;
  /** The value as read: "₱12,400.00", "38 sold". */
  valueText: string;
  /** A quieter second figure beside the value: "38 sold", "24.1%". */
  detail?: string;
  /** A short note under the label. */
  note?: string;
  /** Lines shown on hover or keyboard focus. */
  tooltip?: React.ReactNode;
}

interface RankedBarsProps {
  items: RankedBarItem[];
  /** Names the chart for screen readers: "Best-selling items by revenue". */
  label: string;
  /** One measure, one colour. */
  color?: string;
  /** Number the rows 1, 2, 3 to show rank. */
  numbered?: boolean;
  className?: string;
}

/**
 * Horizontal bars on one shared scale, longest first. The name and the exact
 * figure are always printed, so nothing depends on reading a bar's length or
 * its colour.
 */
export function RankedBars({ items, label, color = chartColors.series[0], numbered, className }: RankedBarsProps) {
  const max = items.reduce((m, item) => Math.max(m, item.value), 0);
  return (
    <ol aria-label={label} className={cn("space-y-1", className)}>
      {items.map((item, index) => {
        const width = max > 0 && item.value > 0 ? Math.max((item.value / max) * 100, 0.75) : 0;
        const row = (
          <li
            tabIndex={item.tooltip ? 0 : undefined}
            className="rounded-sm px-2 py-1.5 outline-none transition-colors hover:bg-ivory focus-visible:bg-ivory focus-visible:ring-2 focus-visible:ring-gold/40"
          >
            <div className="flex items-baseline justify-between gap-4">
              <p className="min-w-0 text-sm text-charcoal">
                {numbered ? <span className="tnum mr-2 text-faint">{index + 1}</span> : null}
                <span className="font-medium">{item.label}</span>
                {item.note ? <span className="ml-2 text-xs text-muted">{item.note}</span> : null}
              </p>
              <p className="tnum shrink-0 text-sm text-charcoal">
                {item.detail ? <span className="mr-3 text-[13px] text-muted">{item.detail}</span> : null}
                <span className="font-medium">{item.valueText}</span>
              </p>
            </div>
            <div className="mt-1.5 border-l border-chart-axis" aria-hidden>
              <div className="h-3 rounded-r-[4px]" style={{ width: `${width}%`, backgroundColor: color }} />
            </div>
          </li>
        );
        return item.tooltip ? (
          <Tooltip key={item.key} label={item.tooltip} side="top">
            {row}
          </Tooltip>
        ) : (
          <React.Fragment key={item.key}>{row}</React.Fragment>
        );
      })}
    </ol>
  );
}

/** Switches a figure between its chart and the same numbers as a table. */
export function ViewToggle({
  value,
  onChange,
  label,
}: {
  value: "chart" | "table";
  onChange: (value: "chart" | "table") => void;
  /** What is being switched, for screen readers: "Best-selling items". */
  label: string;
}) {
  return (
    <Segmented
      label={`${label}: view`}
      value={value}
      onChange={onChange}
      options={[
        { value: "chart", label: "Chart" },
        { value: "table", label: "Table" },
      ]}
    />
  );
}

/** A small either/or control. */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
}: {
  value: T;
  onChange: (value: T) => void;
  options: { value: T; label: string }[];
  label: string;
}) {
  return (
    <div role="group" aria-label={label} className="inline-flex rounded-sm border border-line-strong bg-white p-0.5">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={cn(
            "h-7 rounded-xs px-2.5 text-[13px] transition-colors",
            value === option.value ? "bg-espresso font-medium text-ivory" : "text-muted hover:bg-sand hover:text-charcoal",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
