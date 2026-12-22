/**
 * The transaction form's state and rules, kept free of React and of the
 * network so they can be tested on their own. The database repeats every
 * check; these exist so mistakes are caught while typing.
 */
import type { CustomerLite } from "@/features/customers/api";
import { isISODate, todayInManila } from "@/lib/dates";
import { type DiscountType, formatPeso, parseAmount, saleTotals, toCentavos } from "@/lib/money";
import type { SaleCategory } from "@/types/domain";
import type { SaleDetail, SaveSaleInput } from "./api";

export type LineField = "description" | "quantity" | "unit_price";

export interface LineDraft {
  /** Stable key for React; not stored. */
  key: string;
  /** The stored line's id when editing, so the save updates it in place. */
  id: string | null;
  product_id: string | null;
  package_id: string | null;
  description: string;
  quantity: string;
  unit_price: string;
  /** A short note shown under the description (where the line came from). */
  hint: string | null;
}

export interface FormState {
  customer: CustomerLite | null;
  category: SaleCategory;
  saleDate: string;
  lines: LineDraft[];
  discountType: DiscountType;
  discountValue: string;
  notes: string;
}

export interface FormErrors {
  saleDate?: string;
  lines?: string;
  discount?: string;
  total?: string;
  line: Record<string, Partial<Record<LineField, string>>>;
}

export const MAX_LINES = 200;
const MAX_QUANTITY = 99_999;
const MAX_PRICE = 99_999_999;

export function newKey(): string {
  return crypto.randomUUID();
}

/** A quantity as typed: a positive number with at most two decimals. Anything else is null. */
export function parseQuantity(text: string): number | null {
  const cleaned = text.replace(/,/g, "").trim();
  if (!/^(\d+(\.\d{0,2})?|\.\d{1,2})$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function quantityText(n: number): string {
  return String(Math.round(n * 100) / 100);
}

export function initialState(
  sale: SaleDetail | null,
  presetCustomer: CustomerLite | null,
  today: string = todayInManila(),
): FormState {
  if (!sale) {
    return {
      customer: presetCustomer,
      category: "restaurant",
      saleDate: today,
      lines: [],
      discountType: "none",
      discountValue: "",
      notes: "",
    };
  }
  return {
    customer: sale.customer,
    category: sale.category,
    saleDate: sale.sale_date,
    lines: sale.items.map((item) => ({
      key: newKey(),
      id: item.id,
      product_id: item.product_id,
      package_id: item.package_id,
      description: item.description,
      quantity: quantityText(Number(item.quantity)),
      unit_price: Number(item.unit_price).toFixed(2),
      hint: item.product_id ? "Menu item" : item.package_id ? "Event package" : null,
    })),
    discountType: sale.discount_type,
    discountValue:
      sale.discount_type === "none"
        ? ""
        : sale.discount_type === "percent"
          ? String(Number(sale.discount_value))
          : Number(sale.discount_value).toFixed(2),
    notes: sale.notes ?? "",
  };
}

/** What counts as "changed" for the leave warning. */
export function fingerprint(state: FormState): string {
  return JSON.stringify([
    state.customer?.id ?? null,
    state.category,
    state.saleDate,
    state.lines.map((l) => [l.id, l.product_id, l.package_id, l.description.trim(), l.quantity.trim(), l.unit_price.trim()]),
    state.discountType,
    state.discountType === "none" ? "" : state.discountValue.trim(),
    state.notes.trim(),
  ]);
}

export interface Validation {
  errors: FormErrors;
  valid: boolean;
  /** What to send to the database; null while anything is invalid. */
  input: SaveSaleInput | null;
}

export function validate(state: FormState, sale: SaleDetail | null, today: string = todayInManila()): Validation {
  const errors: FormErrors = { line: {} };

  if (!isISODate(state.saleDate)) errors.saleDate = "Choose the transaction date.";
  else if (state.saleDate > today) errors.saleDate = "The transaction date cannot be in the future.";

  if (state.lines.length === 0) errors.lines = "Add at least one item to the transaction.";
  else if (state.lines.length > MAX_LINES) errors.lines = `A transaction can have at most ${MAX_LINES} items.`;

  const items: SaveSaleInput["items"] = [];
  for (const line of state.lines) {
    const lineErrors: Partial<Record<LineField, string>> = {};
    const description = line.description.trim();
    const quantity = parseQuantity(line.quantity);
    const unitPrice = parseAmount(line.unit_price);

    if (!description) lineErrors.description = "Enter a description.";
    else if (description.length > 300) lineErrors.description = "Keep the description under 300 characters.";

    if (quantity === null) lineErrors.quantity = "Enter a quantity greater than zero, with at most two decimals.";
    else if (quantity > MAX_QUANTITY) lineErrors.quantity = "That quantity is too large.";

    if (line.unit_price.trim() === "" || unitPrice === null) lineErrors.unit_price = "Enter the unit price.";
    else if (unitPrice < 0) lineErrors.unit_price = "The price cannot be negative.";
    else if (unitPrice > MAX_PRICE) lineErrors.unit_price = "That price is too large.";

    if (Object.keys(lineErrors).length > 0) errors.line[line.key] = lineErrors;
    else {
      items.push({
        id: line.id,
        product_id: line.product_id,
        package_id: line.package_id,
        description,
        quantity: quantity as number,
        unit_price: unitPrice as number,
      });
    }
  }

  let discountValue = 0;
  if (state.discountType !== "none") {
    const parsed = parseAmount(state.discountValue);
    if (state.discountValue.trim() === "" || parsed === null) {
      errors.discount = state.discountType === "percent" ? "Enter the discount percentage." : "Enter the discount amount.";
    } else if (parsed < 0) errors.discount = "The discount cannot be negative.";
    else if (state.discountType === "percent" && parsed > 100) errors.discount = "A percentage discount cannot exceed 100%.";
    else discountValue = parsed;
  }

  const linesValid = Object.keys(errors.line).length === 0;
  if (sale && linesValid && !errors.lines && !errors.discount) {
    const totals = saleTotals(items, state.discountType, discountValue);
    if (toCentavos(totals.total) < toCentavos(sale.amount_paid)) {
      errors.total = `The total cannot be less than the ${formatPeso(sale.amount_paid)} already collected. Record a refund instead of removing paid items.`;
    }
  }

  const valid = !errors.saleDate && !errors.lines && !errors.discount && !errors.total && linesValid;
  return {
    errors,
    valid,
    input: valid
      ? {
          id: sale?.id ?? null,
          customerId: state.customer?.id ?? null,
          category: state.category,
          saleDate: state.saleDate,
          discountType: state.discountType,
          discountValue,
          notes: state.notes,
          items,
        }
      : null,
  };
}
