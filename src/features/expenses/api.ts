import { z } from "zod";
import { expenseCategories, PAGE_SIZE, paymentMethods } from "@/lib/constants";
import { isISODate, todayInManila } from "@/lib/dates";
import { unwrapRequired } from "@/lib/errors";
import { fromCentavos, parseAmount, toCentavos } from "@/lib/money";
import { qk, queryClient } from "@/lib/query";
import { RECEIPTS_BUCKET, db } from "@/lib/db";
import { blankToNull, escapeFilter } from "@/lib/utils";
import type { Expense, ExpenseCategory, PaymentMethod } from "@/types/domain";

export interface ExpenseFilters {
  from: string;
  to: string;
  category: ExpenseCategory | null;
  method: PaymentMethod | null;
  /** Matches the description, payee or reference number. */
  search: string;
}

/** Expense records feed the expense and profit figures, so both are refreshed together. */
export function invalidateExpenses(): Promise<void[]> {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: qk.expenses }),
    queryClient.invalidateQueries({ queryKey: qk.reports }),
  ]);
}

function filtered(columns: string, filters: ExpenseFilters, options?: { count: "exact" }) {
  let query = db
    .from("expenses")
    .select(columns, options)
    .gte("expense_date", filters.from)
    .lte("expense_date", filters.to);
  if (filters.category) query = query.eq("category", filters.category);
  if (filters.method) query = query.eq("payment_method", filters.method);
  const term = escapeFilter(filters.search);
  if (term) {
    query = query.or(`description.ilike.%${term}%,payee.ilike.%${term}%,reference_no.ilike.%${term}%`);
  }
  return query;
}

export interface ExpensePage {
  rows: Expense[];
  /** Number of expenses matching the filters, across all pages. */
  total: number;
  /** The requested page lies past the last one (rows were deleted since). */
  outOfRange: boolean;
}

/** One page of the filtered expenses, newest first. `page` is zero-based. */
export async function fetchExpensePage(filters: ExpenseFilters, page: number): Promise<ExpensePage> {
  const start = page * PAGE_SIZE;
  const { data, error, count } = await filtered("*", filters, { count: "exact" })
    .order("expense_date", { ascending: false })
    .order("created_at", { ascending: false })
    .order("id")
    .range(start, start + PAGE_SIZE - 1);
  if (error) {
    if ((error as { code?: string }).code === "PGRST103") return { rows: [], total: 0, outOfRange: true };
    throw error;
  }
  const rows = ((data as unknown as Expense[] | null) ?? []).map((row) => ({ ...row, amount: Number(row.amount) }));
  return { rows, total: count ?? rows.length, outOfRange: false };
}

export interface ExpenseSummary {
  total: number;
  count: number;
  /** Every category, including those with nothing spent. */
  categories: { category: ExpenseCategory; amount: number; count: number }[];
}

const SUMMARY_PAGE = 1000;

/**
 * Totals for every expense matching the filters, not only the page on screen.
 * Amounts are read in pages of 1,000 and added in whole centavos.
 */
export async function fetchExpenseSummary(filters: ExpenseFilters): Promise<ExpenseSummary> {
  const centavos = new Map<ExpenseCategory, number>();
  const counts = new Map<ExpenseCategory, number>();
  for (let offset = 0; ; offset += SUMMARY_PAGE) {
    const { data, error } = await filtered("category, amount", filters)
      .order("expense_date", { ascending: false })
      .order("id")
      .range(offset, offset + SUMMARY_PAGE - 1);
    if (error) {
      if ((error as { code?: string }).code === "PGRST103") break;
      throw error;
    }
    const rows = (data as unknown as { category: ExpenseCategory; amount: number | string }[] | null) ?? [];
    for (const row of rows) {
      centavos.set(row.category, (centavos.get(row.category) ?? 0) + toCentavos(row.amount));
      counts.set(row.category, (counts.get(row.category) ?? 0) + 1);
    }
    if (rows.length < SUMMARY_PAGE) break;
  }
  const categories = expenseCategories.map((category) => ({
    category,
    amount: fromCentavos(centavos.get(category) ?? 0),
    count: counts.get(category) ?? 0,
  }));
  return {
    total: fromCentavos([...centavos.values()].reduce((sum, c) => sum + c, 0)),
    count: [...counts.values()].reduce((sum, c) => sum + c, 0),
    categories,
  };
}

// --- Saving -----------------------------------------------------------------------

export const expenseSchema = z.object({
  expense_date: z
    .string()
    .refine((v) => isISODate(v), "Enter the date of the expense.")
    .refine((v) => !isISODate(v) || v <= todayInManila(), "The date cannot be in the future."),
  category: z.string().refine((v) => (expenseCategories as string[]).includes(v), "Choose a category."),
  description: z
    .string()
    .trim()
    .min(1, "Describe what was paid for.")
    .max(300, "Keep the description under 300 characters."),
  payee: z.string().trim().max(160, "Keep the payee under 160 characters."),
  amount: z
    .string()
    .refine((v) => {
      const n = parseAmount(v);
      return v.trim() !== "" && n !== null && n > 0;
    }, "Enter an amount greater than zero.")
    .refine((v) => (parseAmount(v) ?? 0) <= 9_999_999_999.99, "That amount is too large."),
  payment_method: z.string().refine((v) => (paymentMethods as string[]).includes(v), "Choose how it was paid."),
  reference_no: z.string().trim().max(120, "Keep the reference under 120 characters."),
  notes: z.string().trim().max(2000, "Keep the notes under 2,000 characters."),
});

export type ExpenseFormValues = z.infer<typeof expenseSchema>;

export interface ExpenseRowInput {
  expense_date: string;
  category: ExpenseCategory;
  description: string;
  payee: string | null;
  amount: number;
  payment_method: PaymentMethod;
  reference_no: string | null;
  notes: string | null;
  receipt_path?: string | null;
  receipt_name?: string | null;
}

export function toExpenseRow(values: ExpenseFormValues): ExpenseRowInput {
  return {
    expense_date: values.expense_date,
    category: values.category as ExpenseCategory,
    description: values.description,
    payee: blankToNull(values.payee),
    amount: parseAmount(values.amount) ?? 0,
    payment_method: values.payment_method as PaymentMethod,
    reference_no: blankToNull(values.reference_no),
    notes: blankToNull(values.notes),
  };
}

export async function createExpense(input: ExpenseRowInput): Promise<Expense> {
  return unwrapRequired(await db.from("expenses").insert(input).select("*").single(), "expense") as Expense;
}

export async function updateExpense(id: string, input: ExpenseRowInput): Promise<Expense> {
  return unwrapRequired(
    await db.from("expenses").update(input).eq("id", id).select("*").single(),
    "expense",
  ) as Expense;
}

export async function deleteExpense(id: string): Promise<void> {
  const { error } = await db.from("expenses").delete().eq("id", id);
  if (error) throw error;
}

// --- Supporting documents (private bucket) -------------------------------------------

export const RECEIPT_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};
export const RECEIPT_MAX_BYTES = 10 * 1024 * 1024;

/** Why a file cannot be attached, or null when it can. */
export function receiptProblem(file: File): string | null {
  if (!(file.type in RECEIPT_TYPES)) return "Attach a JPEG, PNG or WebP image, or a PDF.";
  if (file.size > RECEIPT_MAX_BYTES) return "The file is larger than 10 MB. Attach a smaller scan or photo.";
  if (file.size === 0) return "That file is empty.";
  return null;
}

/** Stores a document in the private receipts bucket and returns where it was put. */
export async function uploadReceipt(file: File): Promise<{ path: string; name: string }> {
  const problem = receiptProblem(file);
  if (problem) throw new Error(problem);
  const path = `${todayInManila().slice(0, 4)}/${crypto.randomUUID()}.${RECEIPT_TYPES[file.type]}`;
  const { error } = await db.storage.from(RECEIPTS_BUCKET).upload(path, file, {
    contentType: file.type,
    upsert: false,
  });
  if (error) throw error;
  return { path, name: file.name.slice(0, 200) };
}

export async function removeReceipt(path: string): Promise<void> {
  const { error } = await db.storage.from(RECEIPTS_BUCKET).remove([path]);
  if (error) throw error;
}

/** A link to a stored document that works for one minute. */
export async function receiptSignedUrl(path: string): Promise<string> {
  const { data, error } = await db.storage.from(RECEIPTS_BUCKET).createSignedUrl(path, 60);
  if (error) throw error;
  return data.signedUrl;
}

/**
 * Opens a stored document in a new tab. The tab is opened first, while the
 * click is still being handled, so browsers do not treat it as a pop-up.
 */
export async function openReceipt(path: string): Promise<void> {
  const tab = window.open("", "_blank");
  try {
    const url = await receiptSignedUrl(path);
    if (!tab) throw new Error("Your browser blocked the new tab. Allow pop-ups for this site, then try again.");
    tab.opener = null;
    tab.location.href = url;
  } catch (error) {
    tab?.close();
    throw error;
  }
}

/** "248 KB", "1.4 MB". */
export function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
