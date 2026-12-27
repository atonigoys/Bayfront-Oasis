import { ArrowDownRight, ArrowUpRight, type LucideIcon, Minus } from "lucide-react";
import * as React from "react";
import { Link } from "react-router";
import { Skeleton } from "@/components/ui/display";
import { compareAmounts, formatPercent, formatPeso } from "@/lib/money";
import { cn } from "@/lib/utils";

interface DeltaProps {
  current: number;
  /** The same measure for the comparison period. Null or undefined when there is nothing to compare with. */
  previous: number | null | undefined;
  /** Names the comparison: "vs yesterday", "vs the same days last month". */
  comparedWith: string;
  /** Set for measures where an increase is unwelcome (expenses, refunds, outstanding). */
  upIsBad?: boolean;
  /** How the earlier figure is shown in the tooltip. Defaults to pesos. */
  formatValue?: (value: number) => string;
  className?: string;
}

/**
 * Change against a named earlier period: an arrow, a signed percentage and the
 * period it is measured against. Direction is never carried by colour alone.
 */
export function Delta({ current, previous, comparedWith, upIsBad = false, formatValue = formatPeso, className }: DeltaProps) {
  const change = compareAmounts(current, previous);

  if (change.direction === "none") {
    return <p className={cn("text-xs text-faint", className)}>No earlier period to compare</p>;
  }

  const good = change.direction === "flat" ? null : (change.direction === "up") !== upIsBad;
  const Icon = change.direction === "up" ? ArrowUpRight : change.direction === "down" ? ArrowDownRight : Minus;
  const text = change.fromZero
    ? "Up from zero"
    : change.direction === "flat"
      ? "No change"
      : `${change.direction === "up" ? "+" : ""}${formatPercent(change.ratio)}`;

  return (
    <p
      className={cn("flex flex-wrap items-center gap-x-1.5 text-xs", className)}
      title={`Earlier period: ${formatValue(previous ?? 0)}`}
    >
      <span
        className={cn(
          "inline-flex items-center gap-0.5 font-medium",
          good === null ? "text-muted" : good ? "text-success" : "text-danger",
        )}
      >
        <Icon className="size-3.5" aria-hidden />
        <span className="tnum">{text}</span>
      </span>
      <span className="text-muted">{comparedWith}</span>
    </p>
  );
}

interface StatTileProps {
  label: string;
  /** The formatted figure, e.g. "₱12,400.00" or "18". */
  value: React.ReactNode;
  /** Change against an earlier period. */
  delta?: React.ReactNode;
  /** A plain-language note on what the figure includes. */
  hint?: React.ReactNode;
  /** Makes the whole tile a link to the records behind the figure. */
  to?: string;
  loading?: boolean;
  /** A small picture of what is counted, beside the label. */
  icon?: LucideIcon;
  /** Larger figure for the one number a page leads with. */
  emphasis?: boolean;
  className?: string;
}

/** One headline figure with its label, its change and what it counts. */
export function StatTile({ label, value, delta, hint, to, loading, emphasis, icon: Icon, className }: StatTileProps) {
  const body = (
    <>
      <div className="tile-label flex items-start justify-between gap-3">
        <p className="text-[13px] font-medium leading-5 text-muted">{label}</p>
        {Icon ? (
          <span className="grid size-8 shrink-0 place-items-center rounded-sm bg-gold-wash text-gold-deep" aria-hidden>
            <Icon className="size-4" strokeWidth={1.75} />
          </span>
        ) : null}
      </div>
      {loading ? (
        <Skeleton className={cn("mt-2 w-32", emphasis ? "h-10" : "h-7")} />
      ) : (
        <p
          className={cn(
            "mt-1.5 font-semibold leading-tight tracking-tight text-espresso",
            emphasis ? "text-[clamp(1.5rem,12.5cqi,3rem)]" : "text-[1.625rem]",
          )}
        >
          {value}
        </p>
      )}
      {loading ? <Skeleton className="mt-2.5 h-3.5 w-40" /> : delta ? <div className="mt-2">{delta}</div> : null}
      {hint && !loading ? <p className="mt-1.5 text-xs leading-snug text-faint">{hint}</p> : null}
    </>
  );

  const classes = cn(
    "block rounded-md border border-line bg-white p-4 shadow-card sm:p-5",
    emphasis && "tile-lead @container",
    to && "transition-[border-color,box-shadow] duration-200 hover:border-gold hover:shadow-raised",
    className,
  );

  return to ? (
    <Link to={to} className={classes}>
      {body}
    </Link>
  ) : (
    <div className={classes}>{body}</div>
  );
}
