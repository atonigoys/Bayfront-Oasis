import { Link } from "react-router";
import { chartColors } from "@/lib/constants";
import { formatPercent, formatPeso } from "@/lib/money";
import { cn } from "@/lib/utils";

export interface RankedBarItem {
  key: string;
  label: string;
  value: number;
  /** Colour of the entity. Omit when every row is the same kind of thing. */
  color?: string;
  /** A second, quieter figure for the row: "42 sold", "3 payments". */
  detail?: string;
  /** Makes the label a link to the records behind the row. */
  to?: string;
}

interface RankedBarsProps {
  items: RankedBarItem[];
  formatValue?: (value: number) => string;
  /** Show each row's share of the total beside its value. */
  showShare?: boolean;
  /** The whole the shares are taken from. Defaults to the sum of the rows. */
  total?: number;
  /** Colour for rows without their own. */
  color?: string;
  /** Shown with full hover detail: what the value is, e.g. "revenue". */
  valueNoun?: string;
  className?: string;
}

/**
 * Horizontal bars for comparing amounts across named things. Every row carries
 * its name and exact value as text, so the bars only add the comparison.
 */
export function RankedBars({
  items,
  formatValue = formatPeso,
  showShare = false,
  total,
  color = chartColors.series[0],
  valueNoun,
  className,
}: RankedBarsProps) {
  const max = items.reduce((m, item) => Math.max(m, item.value), 0);
  const whole = total ?? items.reduce((sum, item) => sum + Math.max(item.value, 0), 0);

  return (
    <ul className={cn("space-y-3", className)}>
      {items.map((item) => {
        const width = max > 0 && item.value > 0 ? Math.max((item.value / max) * 100, 0.75) : 0;
        const share = whole > 0 ? item.value / whole : null;
        const hover = [
          `${item.label}: ${formatValue(item.value)}${valueNoun ? ` ${valueNoun}` : ""}`,
          share !== null && showShare ? `${formatPercent(share)} of the total` : null,
          item.detail ?? null,
        ]
          .filter(Boolean)
          .join(" · ");
        return (
          <li
            key={item.key}
            title={hover}
            className="group grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 sm:grid-cols-[minmax(0,11rem)_minmax(0,1fr)_auto]"
          >
            <span className="min-w-0 text-[13px] leading-snug text-charcoal">
              {item.to ? (
                <Link to={item.to} className="block truncate underline-offset-2 hover:underline">
                  {item.label}
                </Link>
              ) : (
                <span className="block truncate">{item.label}</span>
              )}
              {item.detail ? <span className="block truncate text-xs text-faint">{item.detail}</span> : null}
            </span>
            <span className="tnum whitespace-nowrap text-right text-[13px] font-medium text-charcoal sm:order-3">
              {formatValue(item.value)}
              {showShare ? (
                <span className="ml-2 inline-block w-12 text-right font-normal text-muted">
                  {share === null ? "—" : formatPercent(share)}
                </span>
              ) : null}
            </span>
            <span className="col-span-2 block h-3 sm:order-2 sm:col-span-1" aria-hidden>
              <span
                className="block h-full rounded-r-[4px] transition-[filter] group-hover:brightness-90"
                style={{ width: `${width}%`, background: item.color ?? color }}
              />
            </span>
          </li>
        );
      })}
    </ul>
  );
}
