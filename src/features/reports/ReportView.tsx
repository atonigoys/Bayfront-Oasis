import { FileDown, FileSpreadsheet, FlaskConical, Printer } from "lucide-react";
import * as React from "react";
import { flushSync } from "react-dom";
import { Link } from "react-router";
import { toast } from "sonner";
import { ChartCard, type ChartTable, type LegendItem } from "@/components/charts";
import { Button } from "@/components/ui/button";
import { Card, ErrorState, LoadingBlock, Pagination, Table, TD, TFoot, TH, THead, TR } from "@/components/ui/display";
import { type DateRange, formatDate, formatDateRange, formatDateTime } from "@/lib/dates";
import { BRAND } from "@/lib/constants";
import { getErrorMessage } from "@/lib/errors";
import type { ExportCellType, ExportSummaryItem, ExportTable, ExportValue, ReportExport } from "@/lib/export";
import { formatNumber, formatPercent, formatPeso } from "@/lib/money";
import { cn } from "@/lib/utils";
import { useBusinessSettings } from "./api";
import { formatClock } from "./definitions";
import type { ReportDef } from "./catalog";

export interface ReportChart {
  title: string;
  description?: string;
  /** One sentence describing what the chart shows. */
  summary: string;
  legend?: LegendItem[];
  element: React.ReactNode;
  /** False for charts built from text (ranked rows). */
  asImage?: boolean;
  /** Which of the report's tables is the chart's table twin. */
  tableIndex?: number;
  empty: boolean;
  emptyTitle?: string;
}

/** Everything a report shows, built from the records it read. Exports are made from the same object. */
export interface ReportBody {
  summary: ExportSummaryItem[];
  notes: string[];
  tables: ExportTable[];
  chart: ReportChart | null;
}

export interface ReportState {
  loading: boolean;
  error: unknown;
  onRetry: () => void;
  /** Showing the previous figures while new ones load. */
  stale: boolean;
  /** When the figures were read (milliseconds). */
  updatedAt: number;
}

/** Rows a table shows per page on screen. Printing and exports always include every row. */
const ROWS_ON_SCREEN = 100;

export function formatCell(value: ExportValue, type: ExportCellType | undefined): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "number") {
    if (type === "money") return formatPeso(value);
    if (type === "percent") return formatPercent(value);
    return formatNumber(value, 2);
  }
  if (type === "date") return formatDate(value);
  return value;
}

const numeric = (type: ExportCellType | undefined) => type === "money" || type === "number" || type === "percent";

/** A report table as a chart's table twin. */
export function toChartTable(table: ExportTable): ChartTable {
  return {
    caption: table.title,
    columns: table.columns.map((c) => ({ header: c.header, numeric: numeric(c.type) })),
    rows: table.rows.map((row) => table.columns.map((c) => formatCell(row.values[c.key] ?? null, c.type))),
    footer: table.totals
      ? table.columns.map((c) => {
          const v = table.totals?.[c.key] ?? null;
          return v === null ? "" : formatCell(v, typeof v === "string" ? "text" : c.type);
        })
      : undefined,
  };
}

function ReportTable({ table, showAll }: { table: ExportTable; showAll: boolean }) {
  const [page, setPage] = React.useState(0);
  React.useEffect(() => setPage(0), [table.rows.length]);
  const paged = !showAll && table.rows.length > ROWS_ON_SCREEN;
  const rows = paged ? table.rows.slice(page * ROWS_ON_SCREEN, (page + 1) * ROWS_ON_SCREEN) : table.rows;
  const last = table.columns.length - 1;

  return (
    <Card className="report-table mb-4 break-inside-auto">
      <div className="px-5 pt-5">
        <h2 className="text-[15px] font-semibold text-charcoal">{table.title}</h2>
        {table.note ? <p className="mt-0.5 text-[13px] leading-snug text-muted">{table.note}</p> : null}
      </div>
      <div className="pt-3">
        <Table aria-label={table.title}>
          <THead>
            <tr>
              {table.columns.map((c, i) => (
                <TH key={c.key} numeric={numeric(c.type)} className={cn(i === 0 && "pl-5", i === last && "pr-5")}>
                  {c.header}
                </TH>
              ))}
            </tr>
          </THead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <TD colSpan={table.columns.length} className="px-5 py-6 text-center text-muted">
                  No records in this period.
                </TD>
              </tr>
            ) : (
              rows.map((row, r) => (
                <TR key={r} className={cn(row.bold && "bg-ivory/60")}>
                  {table.columns.map((c, i) => {
                    const text = formatCell(row.values[c.key] ?? null, c.type);
                    return (
                      <TD
                        key={c.key}
                        numeric={numeric(c.type)}
                        className={cn(
                          "py-2.5",
                          i === 0 && (row.indent ? "pl-9" : "pl-5"),
                          i === last && "pr-5",
                          row.bold && "font-semibold",
                          c.type === "date" && "tnum whitespace-nowrap",
                        )}
                      >
                        {i === 0 && row.to ? (
                          <Link to={row.to} className="underline-offset-2 hover:underline">
                            {text}
                          </Link>
                        ) : (
                          text
                        )}
                      </TD>
                    );
                  })}
                </TR>
              ))
            )}
          </tbody>
          {table.totals && table.rows.length > 0 ? (
            <TFoot>
              <tr>
                {table.columns.map((c, i) => {
                  const v = table.totals?.[c.key] ?? null;
                  return (
                    <TD
                      key={c.key}
                      numeric={numeric(c.type)}
                      className={cn("py-2.5 font-semibold", i === 0 && "pl-5", i === last && "pr-5")}
                    >
                      {v === null ? "" : formatCell(v, typeof v === "string" ? "text" : c.type)}
                    </TD>
                  );
                })}
              </tr>
            </TFoot>
          ) : null}
        </Table>
        {paged ? (
          <Pagination
            className="no-print"
            page={page}
            pageSize={ROWS_ON_SCREEN}
            total={table.rows.length}
            onPageChange={setPage}
            noun="rows. Printing and exports include all rows"
          />
        ) : null}
      </div>
    </Card>
  );
}

/** Tables with more columns than this print sideways, as they do in the PDF. */
const PORTRAIT_COLUMNS = 6;
const landscapeStyles = "@media print { @page { size: landscape; } }";

const printStyles = `
@media print {
  .report-print .report-table { break-inside: auto; }
  .report-print tr { break-inside: avoid; }
  .report-print thead { display: table-header-group; }
  .report-print tfoot { display: table-row-group; }
  .report-print table { font-size: 10px; }
  .report-print td, .report-print th { padding-top: 4px !important; padding-bottom: 4px !important; }
  .report-print .recharts-wrapper { max-width: 100%; }
}
`;

/** One report: its figures, chart and tables, with PDF, Excel and print outputs made from the same data. */
export function ReportView({
  def,
  range,
  state,
  body,
}: {
  def: ReportDef;
  range: DateRange;
  state: ReportState;
  body: ReportBody | null;
}) {
  const { settings } = useBusinessSettings();
  const [busy, setBusy] = React.useState<"pdf" | "xlsx" | null>(null);
  const [showAll, setShowAll] = React.useState(false);
  const periodLabel = formatDateRange(range.from, range.to);
  const sample = settings.sample_data_loaded;
  const generatedAt = state.updatedAt > 0 ? formatDateTime(new Date(state.updatedAt)) : "—";

  React.useEffect(() => {
    const reset = () => setShowAll(false);
    window.addEventListener("afterprint", reset);
    return () => window.removeEventListener("afterprint", reset);
  }, []);

  const ready = Boolean(body) && !state.loading && !state.error;

  const report: ReportExport | null = body
    ? {
        slug: def.id,
        title: def.title,
        businessName: settings.business_name || settings.legal_name || "Bayfront Oasis",
        logoUrl: settings.logo_url,
        periodLabel,
        from: range.from,
        to: range.to,
        generatedAt,
        notes: body.notes,
        summary: body.summary,
        tables: body.tables,
        includesSampleData: sample,
      }
    : null;

  async function run(kind: "pdf" | "xlsx") {
    if (!report) return;
    setBusy(kind);
    try {
      const mod = await import("@/lib/export");
      await (kind === "pdf" ? mod.exportPdf(report) : mod.exportExcel(report));
      toast.success(`${def.title} saved as ${kind === "pdf" ? "a PDF" : "an Excel file"}.`);
    } catch (e) {
      toast.error(getErrorMessage(e, "The file could not be created. Please try again."));
    } finally {
      setBusy(null);
    }
  }

  function print() {
    flushSync(() => setShowAll(true));
    window.print();
  }

  const chartTable =
    body?.chart && body.chart.tableIndex !== undefined && body.tables[body.chart.tableIndex]
      ? toChartTable(body.tables[body.chart.tableIndex])
      : undefined;

  return (
    <div className="report-print">
      <style>{printStyles}</style>
      {body?.tables.some((table) => table.columns.length > PORTRAIT_COLUMNS) ? <style>{landscapeStyles}</style> : null}

      {/* The printed heading. On screen the page header carries this. */}
      <div className="print-only mb-4">
        <div className="flex items-center gap-4">
          <img src={settings.logo_url || BRAND.logo} alt="" className="h-24 w-auto max-w-48 object-contain" />
          <div>
            <p className="text-lg font-semibold text-espresso">{report?.businessName ?? settings.business_name}</p>
            <p className="text-base font-semibold text-charcoal">{def.title}</p>
            <p className="text-xs text-muted">
              Period: {periodLabel} · Generated {generatedAt} (Philippine time)
              {sample ? " · Includes sample data" : ""}
            </p>
          </div>
        </div>
      </div>

      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-muted" aria-live="polite">
          {state.loading ? "Reading records…" : state.updatedAt > 0 ? `Figures read at ${formatClock(state.updatedAt)}` : null}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => void run("pdf")} disabled={!ready} loading={busy === "pdf"}>
            <FileDown aria-hidden />
            Export PDF
          </Button>
          <Button variant="outline" size="sm" onClick={() => void run("xlsx")} disabled={!ready} loading={busy === "xlsx"}>
            <FileSpreadsheet aria-hidden />
            Export Excel
          </Button>
          <Button variant="outline" size="sm" onClick={print} disabled={!ready}>
            <Printer aria-hidden />
            Print
          </Button>
        </div>
      </div>

      {sample ? (
        <p className="mb-4 flex items-center gap-2 rounded-sm border border-warning/25 bg-warning-wash px-3 py-2 text-[13px] text-warning">
          <FlaskConical className="size-4 shrink-0" aria-hidden />
          Includes sample data. Some of these records are demonstration entries, not real business. Exports are labelled
          the same way.
        </p>
      ) : null}

      {state.error && !body ? (
        <Card>
          <ErrorState error={state.error} onRetry={state.onRetry} title="This report could not be prepared" />
        </Card>
      ) : !body ? (
        <Card>
          <LoadingBlock className="min-h-64" label="Reading records" />
        </Card>
      ) : (
        <div className={cn("transition-opacity duration-200", state.stale && "opacity-55")} aria-busy={state.stale || undefined}>
          {state.error ? (
            <Card className="mb-4">
              <ErrorState error={state.error} onRetry={state.onRetry} title="Part of this report could not be refreshed" />
            </Card>
          ) : null}

          <dl className="mb-4 grid grid-cols-2 gap-px overflow-hidden rounded-md border border-line bg-line shadow-card print-plain sm:grid-cols-3 xl:grid-cols-6">
            {body.summary.map((item, i) => (
              <div key={item.label} className="bg-white px-4 py-3.5">
                <dt className="text-xs leading-snug text-muted">{item.label}</dt>
                <dd className={cn("mt-1 font-semibold leading-tight text-espresso", i === 0 ? "text-2xl" : "text-lg")}>
                  {formatCell(item.value, item.type)}
                </dd>
              </div>
            ))}
          </dl>

          {body.notes.length > 0 ? (
            <ul className="mb-4 space-y-1 text-xs leading-relaxed text-muted">
              {body.notes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          ) : null}

          {body.chart ? (
            <ChartCard
              className="mb-4"
              title={body.chart.title}
              description={body.chart.description}
              summary={body.chart.summary}
              legend={body.chart.legend}
              table={chartTable}
              empty={body.chart.empty}
              emptyTitle={body.chart.emptyTitle ?? "Nothing recorded in this period"}
              asImage={body.chart.asImage ?? true}
            >
              {body.chart.element}
            </ChartCard>
          ) : null}

          {body.tables.map((table) => (
            <ReportTable key={table.title} table={table} showAll={showAll} />
          ))}
        </div>
      )}
    </div>
  );
}
