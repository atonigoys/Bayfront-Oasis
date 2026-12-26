import { z } from "zod";
import { PAGE_SIZE } from "@/lib/constants";
import { unwrap, unwrapRequired } from "@/lib/errors";
import { db } from "@/lib/db";
import { blankToNull, escapeFilter } from "@/lib/utils";
import type { Customer, CustomerSummary, Sale } from "@/types/domain";

/** The few fields needed to show and pick a customer. */
export type CustomerLite = Pick<Customer, "id" | "full_name" | "phone" | "email" | "is_sample">;

export const customerSchema = z.object({
  full_name: z.string().trim().min(1, "Enter the customer's name.").max(160, "Keep the name under 160 characters."),
  phone: z
    .string()
    .trim()
    .max(40, "Keep the number under 40 characters.")
    .refine((v) => v === "" || v.replace(/\D/g, "").length >= 7, "Enter a valid contact number."),
  email: z
    .string()
    .trim()
    .max(254)
    .refine((v) => v === "" || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v), "Enter a valid email address."),
  address: z.string().trim().max(300).optional().default(""),
  notes: z.string().trim().max(2000).optional().default(""),
});

export type CustomerInput = z.input<typeof customerSchema>;

function toRow(input: CustomerInput) {
  return {
    full_name: input.full_name.trim(),
    phone: blankToNull(input.phone),
    email: blankToNull(input.email)?.toLowerCase() ?? null,
    address: blankToNull(input.address),
    notes: blankToNull(input.notes),
  };
}

/** Finds customers by name, phone or email. With no term, returns the most recently added. */
export async function searchCustomers(term: string, limit = 8): Promise<CustomerLite[]> {
  const cleaned = escapeFilter(term);
  let query = db.from("customers").select("id, full_name, phone, email, is_sample").limit(limit);
  if (cleaned) {
    const filters = [`full_name.ilike.%${cleaned}%`, `email.ilike.%${cleaned}%`, `phone.ilike.%${cleaned}%`];
    const digits = cleaned.replace(/\D/g, "");
    if (digits.length >= 3) filters.push(`phone_digits.ilike.%${digits}%`);
    query = query.or(filters.join(",")).order("full_name");
  } else {
    query = query.order("created_at", { ascending: false });
  }
  return (unwrap(await query) as CustomerLite[] | null) ?? [];
}

export async function fetchCustomer(id: string): Promise<Customer> {
  return unwrapRequired(await db.from("customers").select("*").eq("id", id).maybeSingle(), "customer") as Customer;
}

export async function createCustomer(input: CustomerInput): Promise<Customer> {
  return unwrapRequired(await db.from("customers").insert(toRow(input)).select("*").single(), "customer") as Customer;
}

export async function updateCustomer(id: string, input: CustomerInput): Promise<Customer> {
  return unwrapRequired(
    await db.from("customers").update(toRow(input)).eq("id", id).select("*").single(),
    "customer",
  ) as Customer;
}

export async function deleteCustomer(id: string): Promise<void> {
  const { error } = await db.from("customers").delete().eq("id", id);
  if (error) throw error;
}

/* ------------------------------------------------------------------------ */
/* Customer figures and history for the dashboard's customer pages.         */
/* Figures come from the `customer_summaries` view: bookings, transactions,  */
/* total spending (non-voided sales less refunds), outstanding balance and   */
/* last interaction, all worked out by the database.                         */
/* ------------------------------------------------------------------------ */

const CUSTOMER_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isCustomerId(value: string | null | undefined): value is string {
  return typeof value === "string" && CUSTOMER_UUID.test(value);
}

export type CustomerFilter = "all" | "returning" | "balance";
export type CustomerSort = "recent" | "spent" | "name";

export interface CustomerListParams {
  q: string;
  filter: CustomerFilter;
  sort: CustomerSort;
  /** Zero-based page. */
  page: number;
}

export interface CustomerListResult {
  rows: CustomerSummary[];
  total: number;
}

/** One page of customer profiles with their figures, filtered and sorted. */
export async function fetchCustomerSummaries(params: CustomerListParams): Promise<CustomerListResult> {
  let query = db.from("customer_summaries").select("*", { count: "exact" });

  const term = escapeFilter(params.q);
  if (term) {
    const filters = [`full_name.ilike.%${term}%`, `email.ilike.%${term}%`, `phone.ilike.%${term}%`];
    // A number typed without spaces should still find "0917 123 4567" or "+63 917-123-4567".
    const digits = term.replace(/\D/g, "");
    if (digits.length >= 4 && /^[\d\s+-]+$/.test(term)) filters.push(`phone.ilike.%${digits.split("").join("%")}%`);
    query = query.or(filters.join(","));
  }
  if (params.filter === "returning") query = query.eq("is_returning", true);
  if (params.filter === "balance") query = query.gt("outstanding_balance", 0);

  if (params.sort === "spent") query = query.order("total_spent", { ascending: false }).order("full_name");
  else if (params.sort === "name") query = query.order("full_name");
  else query = query.order("last_interaction_at", { ascending: false });

  const start = params.page * PAGE_SIZE;
  const { data, error, count } = await query.order("id").range(start, start + PAGE_SIZE - 1);
  if (error) throw error;
  return { rows: (data as CustomerSummary[] | null) ?? [], total: count ?? 0 };
}

export type TopCustomer = Pick<CustomerSummary, "id" | "full_name" | "total_spent" | "sales_count" | "is_sample">;

export interface CustomerInsights {
  total: number;
  /** Two or more visits. A visit is a sale, or a reservation that is not cancelled and not yet a sale. */
  returning: number;
  withBalance: number;
  /** Highest total spending first. Only customers who have spent something. */
  top: TopCustomer[];
}

async function countCustomers(filter: CustomerFilter): Promise<number> {
  let query = db.from("customer_summaries").select("id", { count: "exact", head: true });
  if (filter === "returning") query = query.eq("is_returning", true);
  if (filter === "balance") query = query.gt("outstanding_balance", 0);
  const { count, error } = await query;
  if (error) throw error;
  return count ?? 0;
}

/** Figures across every customer on record, for the block above the list. */
export async function fetchCustomerInsights(): Promise<CustomerInsights> {
  const [total, returning, withBalance, top] = await Promise.all([
    countCustomers("all"),
    countCustomers("returning"),
    countCustomers("balance"),
    db
      .from("customer_summaries")
      .select("id, full_name, total_spent, sales_count, is_sample")
      .gt("total_spent", 0)
      .order("total_spent", { ascending: false })
      .order("full_name")
      .limit(5),
  ]);
  return { total, returning, withBalance, top: (unwrap(top) as TopCustomer[] | null) ?? [] };
}

/** One customer's profile and figures, or null when the id does not exist. */
export async function fetchCustomerSummary(id: string): Promise<CustomerSummary | null> {
  if (!isCustomerId(id)) return null;
  const data = unwrap(await db.from("customer_summaries").select("*").eq("id", id).maybeSingle());
  return (data as CustomerSummary | null) ?? null;
}

export type CustomerSaleRow = Pick<
  Sale,
  | "id"
  | "reference"
  | "sale_date"
  | "category"
  | "subtotal"
  | "total"
  | "amount_paid"
  | "amount_refunded"
  | "balance_due"
  | "payment_status"
  | "voided_at"
  | "is_sample"
>;

export interface CustomerSalesResult {
  rows: CustomerSaleRow[];
  total: number;
}

/** A customer's sales transactions, newest first. Voided ones are included and marked. */
export async function fetchCustomerSales(customerId: string, limit = 200): Promise<CustomerSalesResult> {
  const { data, error, count } = await db
    .from("sales")
    .select(
      "id, reference, sale_date, category, subtotal, total, amount_paid, amount_refunded, balance_due, payment_status, voided_at, is_sample",
      { count: "exact" },
    )
    .eq("customer_id", customerId)
    .order("sale_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return { rows: (data as CustomerSaleRow[] | null) ?? [], total: count ?? 0 };
}

/**
 * Deletes a customer profile with a readable reason when it is refused.
 * Administrators only; the database refuses while reservations or sales
 * (including voided ones) still point at the profile.
 */
export async function deleteCustomerProfile(id: string): Promise<void> {
  const { data, error } = await db.from("customers").delete().eq("id", id).select("id");
  if (error) {
    const code = (error as { code?: string }).code;
    if (code === "23503" || /foreign key/i.test(error.message)) {
      throw new Error(
        "This customer has reservations or sales transactions on record, so the profile cannot be deleted. Their history has to stay traceable.",
      );
    }
    throw error;
  }
  if (!data || data.length === 0) {
    throw new Error("The profile was not deleted. Only an administrator can delete customers.");
  }
}
