import * as React from "react";
import { Card, EmptyState, ErrorState, LoadingBlock, Table, TD, TFoot, TH, THead, TR } from "@/components/ui/display";
import { cn } from "@/lib/utils";

export interface LegendItem {
  label: string;
  color: string;
  /** Swatch shape: a short stroke for lines, a block for bars. */
  mark?: "line" | "block";
  dashed?: boolean;
}

/** The same data as the chart, as rows. `rows` and `footer` hold one cell per column. */
export interface ChartTable {
  /** Names the table for screen readers. */
  caption: string;
  columns: { header: string; numeric?: boolean }[];
  rows: React.ReactNode[][];
  footer?: React.ReactNode[];
}

/** Series names beside the marks that carry them. Text stays in text colours; the swatch carries identity. */
export function ChartLegend({ items, className }: { items: LegendItem[]; className?: string }) {
  return (
    <ul className={cn("flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted", className)}>
      {items.map((item) => (
        <li key={item.label} className="flex items-center gap-1.5">
          {item.mark === "line" ? (
            <span
              aria-hidden
              className="inline-block w-4 border-t-2"
              style={{ borderColor: item.color, borderTopStyle: item.dashed ? "dashed" : "solid" }}
            />
          ) : (
            <span aria-hidden className="inline-block size-2.5 rounded-[2px]" style={{ background: item.color }} />
          )}
          {item.label}
        </li>
      ))}
    </ul>
  );
}

export function ChartDataTable({ table, className }: { table: ChartTable; className?: string }) {
  return (
    <div className={cn("-mx-5", className)}>
      <Table aria-label={table.caption}>
        <THead>
          <tr>
            {table.columns.map((column, i) => (
              <TH key={i} numeric={column.numeric} className={i === 0 ? "pl-5" : i === table.columns.length - 1 ? "pr-5" : undefined}>
                {column.header}
              </TH>
            ))}
          </tr>
        </THead>
        <tbody>
          {table.rows.map((row, r) => (
            <TR key={r}>
              {row.map((cell, i) => (
                <TD
                  key={i}
                  numeric={table.columns[i]?.numeric}
                  className={cn("py-2.5", i === 0 ? "pl-5 font-medium" : i === row.length - 1 ? "pr-5" : undefined)}
                >
                  {cell}
                </TD>
              ))}
            </TR>
          ))}
        </tbody>
        {table.footer ? (
          <TFoot>
            <tr>
              {table.footer.map((cell, i) => (
                <TD
                  key={i}
                  numeric={table.columns[i]?.numeric}
                  className={cn("py-2.5", i === 0 ? "pl-5" : i === table.footer!.length - 1 ? "pr-5" : undefined)}
                >
                  {cell}
                </TD>
              ))}
            </tr>
          </TFoot>
        ) : null}
      </Table>
    </div>
  );
}

interface ChartCardProps {
  title: string;
  /** What the chart counts, in a sentence. Definitions of the figures go here. */
  description?: React.ReactNode;
  /** One sentence describing what the chart shows, read out in place of the drawing. */
  summary: string;
  /** Shown above the chart when there are two or more series. */
  legend?: LegendItem[];
  /** The table twin. With it, the card offers a Chart / Table switch. */
  table?: ChartTable;
  loading?: boolean;
  error?: unknown;
  onRetry?: () => void;
  /** True when there is nothing to plot. The frame then shows an explanation instead of an empty axis. */
  empty?: boolean;
  emptyTitle?: string;
  emptyDescription?: React.ReactNode;
  emptyAction?: React.ReactNode;
  /** Dims the previous render while newer figures load. */
  stale?: boolean;
  /**
   * Charts drawn as SVG are announced as one image with `summary`. Charts built
   * from text (ranked rows, segmented bars) are already readable: pass false.
   */
  asImage?: boolean;
  action?: React.ReactNode;
  footnote?: React.ReactNode;
  className?: string;
  id?: string;
  children: React.ReactNode;
}

/** The frame every chart sits in: title, legend, a Chart / Table switch, and loading, error and empty states. */
export function ChartCard({
  title,
  description,
  summary,
  legend,
  table,
  loading,
  error,
  onRetry,
  empty,
  emptyTitle = "Nothing to show for this period",
  emptyDescription,
  emptyAction,
  stale,
  asImage = true,
  action,
  footnote,
  className,
  id,
  children,
}: ChartCardProps) {
  const [view, setView] = React.useState<"chart" | "table">("chart");
  const ready = !loading && !error && !empty;

  return (
    <Card className={cn("flex flex-col", className)} id={id}>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 px-5 pt-5">
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold leading-snug text-charcoal">{title}</h2>
          {description ? <p className="mt-0.5 max-w-prose text-[13px] leading-snug text-muted">{description}</p> : null}
        </div>
        <div className="no-print flex shrink-0 items-center gap-2">
          {action}
          {table && ready ? (
            <div className="inline-flex rounded-sm border border-line-strong p-0.5" role="group" aria-label={`${title}: view`}>
              {(["chart", "table"] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={view === option}
                  onClick={() => setView(option)}
                  className={cn(
                    "rounded-xs px-2.5 py-1 text-xs transition-colors",
                    view === option ? "bg-espresso font-medium text-ivory" : "text-muted hover:text-charcoal",
                  )}
                >
                  {option === "chart" ? "Chart" : "Table"}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      </div>

      <div
        className={cn("flex-1 px-5 pb-5 pt-4 transition-opacity duration-200", stale && "opacity-55")}
        aria-busy={loading || stale || undefined}
      >
        {loading ? (
          <LoadingBlock className="min-h-56" />
        ) : error ? (
          <ErrorState error={error} onRetry={onRetry} className="py-10" />
        ) : empty ? (
          <EmptyState title={emptyTitle} description={emptyDescription} action={emptyAction} className="py-10" />
        ) : view === "table" && table ? (
          <ChartDataTable table={table} />
        ) : (
          <>
            {legend && legend.length >= 2 ? <ChartLegend items={legend} className="mb-3" /> : null}
            {asImage ? (
              <div role="img" aria-label={summary}>
                {children}
              </div>
            ) : (
              <div>
                <p className="sr-only">{summary}</p>
                {children}
              </div>
            )}
          </>
        )}
        {footnote && ready ? <div className="mt-3 text-xs leading-snug text-faint">{footnote}</div> : null}
      </div>
    </Card>
  );
}
