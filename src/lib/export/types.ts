/**
 * A report, described once and written out as a PDF, an Excel workbook or a
 * printed page. The on-screen tables are drawn from the same description, so an
 * export always matches what was on the page.
 */

/**
 * text     shown as written
 * money    pesos, two decimals
 * number   a count or quantity
 * percent  a ratio (0.125 is 12.5%)
 * date     a business date, "YYYY-MM-DD"
 */
export type ExportCellType = "text" | "money" | "number" | "percent" | "date";

export type ExportValue = string | number | null;

export interface ExportColumn {
  key: string;
  header: string;
  type?: ExportCellType;
  /** Approximate width in characters, for the Excel column. */
  width?: number;
}

export interface ExportRow {
  values: Record<string, ExportValue | undefined>;
  /** A subtotal or result line. */
  bold?: boolean;
  /** A line that belongs under the bold line above it. */
  indent?: boolean;
  /** Where the row leads on screen. Not exported. */
  to?: string;
}

export interface ExportTable {
  title: string;
  /** What the rows are and any limit on them. */
  note?: string;
  columns: ExportColumn[];
  rows: ExportRow[];
  /** The totals row, keyed like a data row. The first column usually holds the word "Total". */
  totals?: Record<string, ExportValue | undefined>;
}

export interface ExportSummaryItem {
  label: string;
  value: ExportValue;
  type?: ExportCellType;
}

export interface ReportExport {
  /** Used in the file name: "daily-sales". */
  slug: string;
  title: string;
  businessName: string;
  /** A logo uploaded in Settings. The built-in one is used when there is none. */
  logoUrl?: string | null;
  /** The period in words: "Dec 1 – 21, 2026". */
  periodLabel: string;
  from: string;
  to: string;
  /** When the figures were read, already formatted in Manila time. */
  generatedAt: string;
  /** Definitions, limits and warnings printed under the heading. */
  notes: string[];
  summary: ExportSummaryItem[];
  tables: ExportTable[];
  includesSampleData: boolean;
}

export const SAMPLE_DATA_NOTE = "Includes sample data: some of these records are demonstration entries, not real business.";

/** bayfront-oasis_daily-sales_2026-12-01_2026-12-21.pdf */
export function exportFileName(report: Pick<ReportExport, "slug" | "from" | "to" | "includesSampleData">, extension: "pdf" | "xlsx"): string {
  const sample = report.includesSampleData ? "_includes-sample-data" : "";
  return `bayfront-oasis_${report.slug}_${report.from}_${report.to}${sample}.${extension}`;
}
