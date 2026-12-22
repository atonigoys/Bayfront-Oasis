/**
 * Money helpers. Amounts are Philippine pesos with two decimal places.
 *
 * The database is the authority on every stored total. These functions mirror
 * its arithmetic exactly (integer centavos, round half up) so that what staff
 * see while typing is what gets saved.
 */

export type DiscountType = "none" | "amount" | "percent";

export interface LineInput {
  quantity: number;
  unit_price: number;
}

export interface SaleTotals {
  subtotal: number;
  discountAmount: number;
  total: number;
}

/** Converts pesos to whole centavos. Non-numeric input counts as zero. */
export function toCentavos(amount: number | string | null | undefined): number {
  const n = typeof amount === "string" ? Number(amount.replace(/,/g, "")) : Number(amount ?? 0);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100);
}

export function fromCentavos(centavos: number): number {
  return Math.round(centavos) / 100;
}

/** quantity × unit price, rounded to the centavo. Quantities may have two decimals. */
export function lineTotalCentavos(quantity: number, unitPrice: number): number {
  const qtyHundredths = Math.round((Number.isFinite(quantity) ? quantity : 0) * 100);
  const priceCentavos = toCentavos(unitPrice);
  return Math.floor((qtyHundredths * priceCentavos + 50) / 100);
}

export function lineTotal(quantity: number, unitPrice: number): number {
  return fromCentavos(lineTotalCentavos(quantity, unitPrice));
}

/** Subtotal, discount and total for a set of lines, as the database computes them. */
export function saleTotals(lines: LineInput[], discountType: DiscountType, discountValue: number): SaleTotals {
  const subtotalC = lines.reduce((sum, l) => sum + lineTotalCentavos(l.quantity, l.unit_price), 0);
  let discountC = 0;
  if (discountType === "amount") {
    discountC = Math.min(Math.max(toCentavos(discountValue), 0), subtotalC);
  } else if (discountType === "percent") {
    const percentHundredths = Math.round(Math.min(Math.max(discountValue || 0, 0), 100) * 100);
    discountC = Math.floor((subtotalC * percentHundredths + 5000) / 10000);
  }
  return {
    subtotal: fromCentavos(subtotalC),
    discountAmount: fromCentavos(discountC),
    total: fromCentavos(subtotalC - discountC),
  };
}

const pesoFormat = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const pesoWholeFormat = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

/** ₱1,234.50. Null and undefined render as an em dash so "no value" never looks like zero. */
export function formatPeso(amount: number | string | null | undefined, options: { whole?: boolean } = {}): string {
  if (amount === null || amount === undefined || amount === "") return "—";
  const n = Number(amount);
  if (!Number.isFinite(n)) return "—";
  return (options.whole ? pesoWholeFormat : pesoFormat).format(n);
}

/** ₱12.9K, ₱4.2M. For chart axes and tight tiles; exact values stay available nearby. */
export function formatPesoCompact(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) return "—";
  const abs = Math.abs(amount);
  const sign = amount < 0 ? "−" : "";
  if (abs >= 1_000_000_000) return `${sign}₱${trimZero(abs / 1_000_000_000)}B`;
  if (abs >= 1_000_000) return `${sign}₱${trimZero(abs / 1_000_000)}M`;
  if (abs >= 10_000) return `${sign}₱${trimZero(abs / 1_000)}K`;
  return `${sign}₱${Math.round(abs).toLocaleString("en-PH")}`;
}

function trimZero(n: number): string {
  const fixed = n >= 100 ? n.toFixed(0) : n.toFixed(1);
  return fixed.replace(/\.0$/, "");
}

export function formatNumber(n: number | null | undefined, maximumFractionDigits = 0): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  return n.toLocaleString("en-PH", { maximumFractionDigits });
}

/** Parses what a person types into a money field: "1,250.50" becomes 1250.5; junk becomes null. */
export function parseAmount(input: string | number | null | undefined): number | null {
  if (input === null || input === undefined) return null;
  if (typeof input === "number") return Number.isFinite(input) ? fromCentavos(toCentavos(input)) : null;
  const cleaned = input.replace(/[₱,\s]/g, "");
  if (cleaned === "" || !/^-?\d*\.?\d*$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? fromCentavos(toCentavos(n)) : null;
}

export interface Change {
  /** Fractional change: 0.125 is +12.5%. Null when there is no earlier figure to compare with. */
  ratio: number | null;
  direction: "up" | "down" | "flat" | "none";
  /** True when the previous period was zero and the current one is not. */
  fromZero: boolean;
}

/** Period-over-period change. A previous value of zero has no percentage; it is reported as "from zero". */
export function compareAmounts(current: number, previous: number | null | undefined): Change {
  if (previous === null || previous === undefined || !Number.isFinite(previous)) {
    return { ratio: null, direction: "none", fromZero: false };
  }
  if (previous === 0) {
    if (current === 0) return { ratio: 0, direction: "flat", fromZero: false };
    return { ratio: null, direction: current > 0 ? "up" : "down", fromZero: true };
  }
  const ratio = (current - previous) / Math.abs(previous);
  const direction = Math.abs(ratio) < 0.0005 ? "flat" : ratio > 0 ? "up" : "down";
  return { ratio, direction, fromZero: false };
}

export function formatPercent(ratio: number | null | undefined, digits = 1): string {
  if (ratio === null || ratio === undefined || !Number.isFinite(ratio)) return "—";
  const pct = ratio * 100;
  const text = Math.abs(pct) >= 100 ? pct.toFixed(0) : pct.toFixed(digits);
  return `${text.replace(/^-/, "−")}%`;
}
