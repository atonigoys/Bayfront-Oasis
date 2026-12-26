import type { CellDef, RowInput, Styles } from "jspdf-autotable";
import { formatDate } from "@/lib/dates";
import { fitLogo, loadExportLogo } from "./logo";
import {
  type ExportCellType,
  type ExportColumn,
  exportFileName,
  type ExportValue,
  type ReportExport,
  SAMPLE_DATA_NOTE,
} from "./types";

const INK: [number, number, number] = [37, 37, 37];
const MUTED: [number, number, number] = [110, 98, 87];
const ESPRESSO: [number, number, number] = [40, 21, 9];
const LINE: [number, number, number] = [209, 196, 176];
const WASH: [number, number, number] = [248, 245, 239];

const isNumeric = (type: ExportCellType | undefined) => type === "money" || type === "number" || type === "percent";

/**
 * The PDF's built-in fonts cover Western European text only. They have no peso
 * sign, so amounts are printed as plain numbers under a "(PHP)" heading, and
 * the few typographic characters the fonts lack are replaced with plain ones.
 */
function pdfSafe(text: string): string {
  return text
    .replace(/₱\s?/g, "PHP ")
    .replace(/[\u2012\u2013\u2014\u2212]/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2026/g, "...")
    .replace(/[\u00A0\u2009\u202F]/g, " ")
    .replace(/[^\u0009\u000A\u0020-\u00FF]/g, "?");
}

function plainNumber(value: number, fractionDigits: number): string {
  const text = Math.abs(value).toLocaleString("en-US", {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  });
  return value < 0 ? `-${text}` : text;
}

function cellText(value: ExportValue, type: ExportCellType | undefined): string {
  if (value === null || value === undefined || value === "") return type && isNumeric(type) ? "-" : "";
  if (typeof value === "number") {
    if (type === "money") return plainNumber(value, 2);
    if (type === "percent") return `${plainNumber(value * 100, 1)}%`;
    return Number.isInteger(value) ? plainNumber(value, 0) : plainNumber(value, 2);
  }
  if (type === "date") return pdfSafe(formatDate(value));
  return pdfSafe(value);
}

const header = (column: ExportColumn) => pdfSafe(column.type === "money" ? `${column.header} (PHP)` : column.header);

/** Writes the report as an A4 PDF and starts the download. */
export async function exportPdf(report: ReportExport): Promise<void> {
  const [{ jsPDF }, { autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);

  const widest = report.tables.reduce((max, table) => Math.max(max, table.columns.length), 0);
  const doc = new jsPDF({ orientation: widest > 6 ? "landscape" : "portrait", unit: "mm", format: "a4" });
  const margin = 14;
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const contentWidth = pageWidth - margin * 2;

  doc.setProperties({ title: `${report.title} - ${report.periodLabel}`, author: report.businessName, creator: report.businessName });

  // Heading: the logo, with the report's details beside it
  const logo = await loadExportLogo(report.logoUrl);
  let textX = margin;
  let logoBottom = 0;
  let y = margin + 4;
  if (logo) {
    const size = fitLogo(logo, 50, 27);
    const top = margin - 4;
    doc.addImage(logo.dataUrl, "PNG", margin, top, size.width, size.height, "logo", "FAST");
    textX = margin + size.width + 6;
    logoBottom = top + size.height;
    y = top + 7;
  }
  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.setTextColor(...ESPRESSO);
  doc.text(pdfSafe(report.businessName), textX, y);
  y += 7.5;
  doc.setFontSize(12);
  doc.setTextColor(...INK);
  doc.text(pdfSafe(report.title), textX, y);
  y += 5.5;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(...MUTED);
  doc.text(pdfSafe(`Period: ${report.periodLabel}`), textX, y);
  y += 4.5;
  doc.text(pdfSafe(`Generated: ${report.generatedAt} (Philippine time)`), textX, y);
  y = Math.max(y + 3, logoBottom + 2);

  const notes = report.includesSampleData ? [SAMPLE_DATA_NOTE, ...report.notes] : report.notes;
  if (notes.length > 0) {
    doc.setFontSize(8);
    for (const note of notes) {
      const lines = doc.splitTextToSize(pdfSafe(note), contentWidth) as string[];
      y += 3.6;
      doc.text(lines, margin, y);
      y += (lines.length - 1) * 3.4;
    }
  }
  y += 4;
  doc.setDrawColor(...LINE);
  doc.setLineWidth(0.2);
  doc.line(margin, y, pageWidth - margin, y);
  y += 4;

  const base: Partial<Styles> = {
    font: "helvetica",
    fontSize: 8.5,
    textColor: INK,
    cellPadding: { top: 1.7, bottom: 1.7, left: 2, right: 2 },
    lineColor: LINE,
    lineWidth: { bottom: 0.1 },
    overflow: "linebreak",
  };

  // Summary figures
  if (report.summary.length > 0) {
    autoTable(doc, {
      startY: y,
      theme: "plain",
      margin: { left: margin, right: margin },
      tableWidth: Math.min(contentWidth, 110),
      styles: base,
      body: report.summary.map((item): RowInput => [
        { content: pdfSafe(item.type === "money" ? `${item.label} (PHP)` : item.label), styles: { textColor: MUTED } },
        { content: cellText(item.value, item.type), styles: { halign: "right", fontStyle: "bold" } },
      ]),
    });
    y = lastTableEnd(doc, y) + 8;
  }

  // Tables
  for (const table of report.tables) {
    if (y > pageHeight - 40) {
      doc.addPage();
      y = margin + 4;
    }
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10.5);
    doc.setTextColor(...INK);
    doc.text(pdfSafe(table.title), margin, y);
    y += 2;
    if (table.note) {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      doc.setTextColor(...MUTED);
      const lines = doc.splitTextToSize(pdfSafe(table.note), contentWidth) as string[];
      y += 3;
      doc.text(lines, margin, y);
      y += (lines.length - 1) * 3.4 + 1.5;
    }

    const align = (column: ExportColumn): Partial<Styles> => ({ halign: isNumeric(column.type) ? "right" : "left" });

    const head: RowInput[] = [
      table.columns.map((column): CellDef => ({ content: header(column), styles: align(column) })),
    ];
    const body: RowInput[] =
      table.rows.length > 0
        ? table.rows.map((row) =>
            table.columns.map((column, i): CellDef => ({
              content: `${row.indent && i === 0 ? "    " : ""}${cellText(row.values[column.key] ?? null, column.type)}`,
              styles: { ...align(column), fontStyle: row.bold ? "bold" : "normal" },
            })),
          )
        : [[{ content: "No records in this period.", colSpan: table.columns.length, styles: { textColor: MUTED } }]];
    const foot: RowInput[] | undefined = table.totals
      ? [
          table.columns.map((column): CellDef => ({
            content: cellText(
              table.totals?.[column.key] ?? null,
              typeof table.totals?.[column.key] === "number" ? column.type : "text",
            ),
            styles: align(column),
          })),
        ]
      : undefined;

    autoTable(doc, {
      startY: y + 2,
      theme: "plain",
      margin: { left: margin, right: margin, bottom: 16 },
      styles: base,
      headStyles: { fillColor: ESPRESSO, textColor: [255, 255, 255], fontStyle: "bold", lineWidth: 0 },
      footStyles: { fillColor: WASH, textColor: INK, fontStyle: "bold", lineColor: LINE, lineWidth: { top: 0.3 } },
      showHead: "everyPage",
      showFoot: "lastPage",
      rowPageBreak: "avoid",
      head,
      body,
      foot,
    });
    y = lastTableEnd(doc, y) + 9;
  }

  // Page footers
  const pages = doc.getNumberOfPages();
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(...MUTED);
  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page);
    doc.text(pdfSafe(`${report.businessName} - ${report.title} - ${report.periodLabel}`), margin, pageHeight - 8);
    doc.text(`Page ${page} of ${pages}`, pageWidth - margin, pageHeight - 8, { align: "right" });
  }

  await doc.save(exportFileName(report, "pdf"), { returnPromise: true });
}

function lastTableEnd(doc: unknown, fallback: number): number {
  const last = (doc as { lastAutoTable?: { finalY?: number } | false }).lastAutoTable;
  return last && typeof last.finalY === "number" ? last.finalY : fallback;
}
