import type { Cell, CellObject, Row } from "write-excel-file/browser";
import { fitLogo, loadExportLogo } from "./logo";
import {
  type ExportCellType,
  type ExportColumn,
  exportFileName,
  type ExportValue,
  type ReportExport,
  SAMPLE_DATA_NOTE,
} from "./types";

const HEADER_FILL = "#F1EBE1";
const isNumeric = (type: ExportCellType | undefined) => type === "money" || type === "number" || type === "percent";

const numberFormats: Record<"money" | "number" | "percent", string> = {
  money: "#,##0.00",
  number: "#,##0.##",
  percent: "0.0%",
};

/** A typed cell: numbers stay numbers (with a display format) so the sheet can be summed and sorted. */
function dataCell(value: ExportValue, type: ExportCellType | undefined, style: { bold?: boolean; indent?: boolean } = {}): Cell {
  if (value === null || value === undefined || value === "") return null;
  const fontWeight = style.bold ? ("bold" as const) : undefined;
  if (typeof value === "number") {
    const kind = type === "money" || type === "percent" ? type : "number";
    const cell: CellObject = { value, type: Number, format: numberFormats[kind], align: "right", fontWeight };
    return cell;
  }
  const cell: CellObject = { value, type: String, fontWeight, indent: style.indent ? 1 : undefined };
  return cell;
}

function headerCell(column: ExportColumn): Cell {
  return {
    value: column.type === "money" ? `${column.header} (PHP)` : column.header,
    type: String,
    fontWeight: "bold",
    backgroundColor: HEADER_FILL,
    align: isNumeric(column.type) ? "right" : "left",
  };
}

function defaultWidth(column: ExportColumn): number {
  if (column.width) return column.width;
  switch (column.type) {
    case "money":
      return 18;
    case "number":
    case "percent":
      return 14;
    case "date":
      return 13;
    default:
      return 26;
  }
}

/** Excel sheet names: at most 31 characters, none of []:*?/\ and no duplicates. */
function sheetNames(titles: string[]): string[] {
  const used = new Set<string>(["summary"]);
  return titles.map((title, index) => {
    const base = title.replace(/[[\]:*?/\\]/g, " ").replace(/\s+/g, " ").trim().slice(0, 28) || `Table ${index + 1}`;
    let name = base;
    let n = 2;
    while (used.has(name.toLowerCase())) {
      name = `${base} ${n}`;
      n += 1;
    }
    used.add(name.toLowerCase());
    return name;
  });
}

/** Writes the report as a workbook (a Summary sheet, then one sheet per table) and starts the download. */
export async function exportExcel(report: ReportExport): Promise<void> {
  const { default: writeXlsxFile } = await import("write-excel-file/browser");

  const notes = report.includesSampleData ? [SAMPLE_DATA_NOTE, ...report.notes] : report.notes;
  const bold = (value: string): Cell => ({ value, type: String, fontWeight: "bold" });

  const logo = await loadExportLogo(report.logoUrl);
  const logoSize = logo ? fitLogo(logo, 240, 120) : null;

  const summary: Row[] = [
    // An empty row, tall enough to hold the logo (row heights are in points, 0.75 to the pixel).
    ...(logoSize ? [[{ value: "", type: String, height: Math.ceil((logoSize.height + 12) * 0.75) }] as Row] : []),
    [{ value: report.businessName, type: String, fontWeight: "bold", fontSize: 14 }],
    [bold(report.title)],
    ["Period", report.periodLabel],
    ["From", report.from],
    ["To", report.to],
    ["Generated (Philippine time)", report.generatedAt],
    ...notes.map((note): Row => [{ value: note, type: String, wrap: true }]),
    [],
    [
      { value: "Figure", type: String, fontWeight: "bold", backgroundColor: HEADER_FILL },
      { value: "Value", type: String, fontWeight: "bold", backgroundColor: HEADER_FILL, align: "right" },
    ],
    ...report.summary.map((item): Row => [
      item.type === "money" ? `${item.label} (PHP)` : item.label,
      dataCell(item.value, item.type, { bold: true }),
    ]),
  ];

  const names = sheetNames(report.tables.map((table) => table.title));

  const sheets = [
    {
      data: summary,
      sheet: "Summary",
      columns: [{ width: 46 }, { width: 24 }],
      images:
        logo && logoSize
          ? [
              {
                content: logo.blob,
                contentType: "image/png",
                width: Math.round(logoSize.width),
                height: Math.round(logoSize.height),
                dpi: 96,
                anchor: { row: 1, column: 1 },
                offsetX: 4,
                offsetY: 4,
                title: "Logo",
                description: `${report.businessName} logo`,
              },
            ]
          : undefined,
    },
    ...report.tables.map((table, index) => {
      const data: Row[] = [
        table.columns.map(headerCell),
        ...table.rows.map((row): Row =>
          table.columns.map((column, i) =>
            dataCell(row.values[column.key] ?? null, column.type, { bold: row.bold, indent: row.indent && i === 0 }),
          ),
        ),
      ];
      if (table.totals) {
        data.push(
          table.columns.map((column): Cell => {
            const cell = dataCell(table.totals?.[column.key] ?? null, column.type, { bold: true });
            return cell && typeof cell === "object" && !(cell instanceof Date)
              ? { ...cell, topBorderStyle: "thin", backgroundColor: "#F8F5EF" }
              : cell;
          }),
        );
      }
      if (table.note) {
        data.push([], [{ value: table.note, type: String, fontStyle: "italic" }]);
      }
      return {
        data,
        sheet: names[index],
        columns: table.columns.map((column) => ({ width: defaultWidth(column) })),
        stickyRowsCount: 1,
      };
    }),
  ];

  await writeXlsxFile(sheets, { worker: false }).toFile(exportFileName(report, "xlsx"));
}
