import * as React from "react";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, LoadingBlock } from "@/components/ui/display";
import { paymentMethodLabels, paymentStatusLabels, saleCategoryLabels } from "@/lib/constants";
import { formatDate, formatDateTime } from "@/lib/dates";
import { formatNumber, formatPeso } from "@/lib/money";
import type { AuditLog, PaymentMethod, PaymentStatus, SaleCategory } from "@/types/domain";
import { useSaleHistory } from "./api";

/** One thing that happened to a transaction: a save, a payment, a refund, a void. */
export interface HistoryEvent {
  key: string;
  at: string;
  actor: string | null;
  title: string;
  lines: string[];
}

type Row = Record<string, unknown>;

const moneyFields = new Set(["subtotal", "discount_amount", "total", "amount_paid", "amount_refunded", "balance_due", "unit_price"]);

/** Fields of the transaction worth reporting, in reading order. Others are bookkeeping. */
const saleFieldLabels: [string, string][] = [
  ["sale_date", "Transaction date"],
  ["category", "Category"],
  ["customer_id", "Customer"],
  ["subtotal", "Subtotal"],
  ["discount_type", "Discount type"],
  ["discount_value", "Discount value"],
  ["discount_amount", "Discount"],
  ["total", "Total"],
  ["amount_paid", "Collected"],
  ["amount_refunded", "Refunded"],
  ["balance_due", "Balance due"],
  ["payment_status", "Payment status"],
  ["notes", "Notes"],
];

const discountTypeLabels: Record<string, string> = { none: "No discount", amount: "Fixed amount", percent: "Percentage" };

function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a === null || a === undefined || b === null || b === undefined) return (a ?? null) === (b ?? null);
  const na = Number(a);
  const nb = Number(b);
  if (typeof a !== "boolean" && typeof b !== "boolean" && Number.isFinite(na) && Number.isFinite(nb) && String(a).trim() !== "" && String(b).trim() !== "") {
    return na === nb;
  }
  return String(a) === String(b);
}

function show(field: string, value: unknown): string {
  if (value === null || value === undefined || value === "") return "none";
  if (moneyFields.has(field)) return formatPeso(Number(value));
  switch (field) {
    case "payment_status":
      return paymentStatusLabels[value as PaymentStatus] ?? String(value);
    case "category":
      return saleCategoryLabels[value as SaleCategory] ?? String(value);
    case "discount_type":
      return discountTypeLabels[String(value)] ?? String(value);
    case "discount_value":
    case "quantity":
      return formatNumber(Number(value), 2);
    case "sale_date":
      return formatDate(String(value));
    default:
      return String(value);
  }
}

function itemText(row: Row | null, fallback: string | null): string {
  const description = (row?.description as string | undefined) ?? fallback ?? "Item";
  if (row?.quantity === undefined || row?.unit_price === undefined) return description;
  return `${description}, ${formatNumber(Number(row.quantity), 2)} × ${formatPeso(Number(row.unit_price))}`;
}

function describeSaleChanges(updates: AuditLog[]): string[] {
  // Several automatic recalculations can happen within one save; report the net change per field.
  const first = new Map<string, unknown>();
  const last = new Map<string, unknown>();
  for (const log of updates) {
    for (const field of log.changed_fields ?? []) {
      if (!first.has(field)) first.set(field, (log.old_data as Row | null)?.[field]);
      last.set(field, (log.new_data as Row | null)?.[field]);
    }
  }
  const lines: string[] = [];
  for (const [field, label] of saleFieldLabels) {
    if (!last.has(field) || sameValue(first.get(field), last.get(field))) continue;
    if (field === "customer_id") {
      lines.push(last.get(field) ? (first.get(field) ? "Customer changed" : "Customer assigned") : "Customer removed");
    } else if (field === "notes") {
      lines.push(last.get(field) ? "Notes changed" : "Notes removed");
    } else {
      lines.push(`${label}: ${show(field, first.get(field))} → ${show(field, last.get(field))}`);
    }
  }
  return lines;
}

function describeGroup(logs: AuditLog[]): { title: string; lines: string[] } {
  const saleLogs = logs.filter((l) => l.table_name === "sales");
  const itemLogs = logs.filter((l) => l.table_name === "sale_items");
  const paymentLogs = logs.filter((l) => l.table_name === "payments");
  const lines: string[] = [];
  const titles: string[] = [];

  const created = saleLogs.find((l) => l.action === "insert");
  const saleUpdates = saleLogs.filter((l) => l.action === "update");
  const voided = saleUpdates.find((l) => (l.new_data as Row | null)?.voided_at);

  if (created) {
    titles.push((created.new_data as Row | null)?.booking_id ? "Created from a reservation" : "Transaction recorded");
  }
  if (voided) {
    titles.push("Transaction voided");
    const reason = (voided.new_data as Row | null)?.void_reason;
    if (reason) lines.push(`Reason: ${String(reason)}`);
  }

  for (const log of itemLogs) {
    if (log.action === "insert") lines.push(`Item added: ${itemText(log.new_data as Row | null, log.record_label)}`);
    else if (log.action === "delete") lines.push(`Item removed: ${itemText(log.old_data as Row | null, log.record_label)}`);
    else {
      const parts = (log.changed_fields ?? [])
        .filter((f) => f === "description" || f === "quantity" || f === "unit_price")
        .map((f) => {
          const label = f === "description" ? "description" : f === "quantity" ? "quantity" : "unit price";
          return `${label} ${show(f, (log.old_data as Row | null)?.[f])} → ${show(f, (log.new_data as Row | null)?.[f])}`;
        });
      if (parts.length > 0) lines.push(`Item changed: ${log.record_label ?? "item"}: ${parts.join(", ")}`);
    }
  }

  for (const log of paymentLogs) {
    const row = (log.action === "delete" ? log.old_data : log.new_data) as Row | null;
    const reference = log.record_label ?? "Entry";
    if (log.action === "insert") {
      const refund = row?.kind === "refund";
      const method = paymentMethodLabels[row?.method as PaymentMethod] ?? "";
      titles.push(refund ? "Refund issued" : "Payment recorded");
      lines.push(
        `${reference}: ${refund ? "−" : ""}${formatPeso(Number(row?.amount ?? 0))}${method ? ` by ${method}` : ""}` +
          (refund && row?.notes ? ` (${String(row.notes)})` : ""),
      );
    } else if (log.action === "update" && row?.voided_at) {
      titles.push("Payment entry voided");
      lines.push(`${reference} voided${row.void_reason ? `: ${String(row.void_reason)}` : ""}`);
    } else if (log.action === "update" && (log.changed_fields ?? []).includes("sale_id") && row?.sale_id) {
      lines.push(`${reference}: deposit carried over from the reservation`);
    }
  }

  if (!voided) {
    const changes = describeSaleChanges(saleUpdates);
    if (created) {
      const total = changes.find((line) => line.startsWith("Total:"));
      if (total) lines.push(`Total: ${total.split(" → ")[1] ?? ""}`.trim());
    } else {
      lines.push(...changes);
    }
  }

  if (titles.length === 0) titles.push(itemLogs.length > 0 || saleUpdates.length > 0 ? "Transaction updated" : "Record changed");
  return { title: [...new Set(titles)].join(" · "), lines };
}

/**
 * Folds raw audit rows into events. Everything written by one database
 * transaction carries the same timestamp, so one save, payment or void becomes
 * one entry however many rows it touched.
 */
export function buildHistory(logs: AuditLog[]): HistoryEvent[] {
  const groups = new Map<string, AuditLog[]>();
  for (const log of logs) {
    const key = `${log.occurred_at}|${log.actor_id ?? ""}`;
    const group = groups.get(key);
    if (group) group.push(log);
    else groups.set(key, [log]);
  }
  const events: HistoryEvent[] = [];
  for (const [key, group] of groups) {
    const ordered = [...group].sort((a, b) => a.id - b.id);
    const { title, lines } = describeGroup(ordered);
    if (lines.length === 0 && title === "Record changed") continue;
    events.push({
      key,
      at: ordered[0].occurred_at,
      actor: ordered.find((l) => l.actor_name)?.actor_name ?? null,
      title,
      lines,
    });
  }
  return events.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
}

interface SaleHistoryProps {
  saleId: string;
  /** Ids of the transaction's current lines and payment entries. */
  relatedIds: string[];
  /** Changes whenever the transaction or its payments change, so the history is read again. */
  version: string;
}

/**
 * Change history from the audit log, for administrators. Read on request:
 * it is consulted rarely and scans more than the rest of the page.
 */
export function SaleHistory({ saleId, relatedIds, version }: SaleHistoryProps) {
  const [open, setOpen] = React.useState(false);
  const history = useSaleHistory(saleId, relatedIds, version, open);
  const events = React.useMemo(() => buildHistory(history.data ?? []), [history.data]);

  if (!open) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13px] leading-snug text-muted">
          Who recorded, edited, paid, refunded or voided this transaction, from the audit log.
        </p>
        <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
          Show change history
        </Button>
      </div>
    );
  }

  if (history.isPending) return <LoadingBlock label="Reading the audit log" className="min-h-24" />;
  if (history.isError) {
    return <ErrorState error={history.error} onRetry={() => void history.refetch()} title="The history could not be loaded" className="py-6" />;
  }
  if (events.length === 0) {
    return (
      <EmptyState
        title="No audit entries for this transaction"
        description="Records loaded as sample data are not written to the audit log."
        className="py-8"
      />
    );
  }

  return (
    <div>
      <ol className="divide-y divide-line">
        {events.map((event) => (
          <li key={event.key} className="grid gap-x-6 gap-y-1 py-3 sm:grid-cols-[13rem_minmax(0,1fr)]">
            <div className="text-[13px] leading-snug">
              <p className="tnum text-charcoal">{formatDateTime(event.at)}</p>
              <p className="text-muted">{event.actor ?? "System"}</p>
            </div>
            <div className="min-w-0">
              <p className="text-sm font-medium text-charcoal">{event.title}</p>
              {event.lines.length > 0 ? (
                <ul className="mt-1 space-y-0.5 text-[13px] leading-snug text-muted">
                  {event.lines.map((line, i) => (
                    <li key={i} className="break-words">
                      {line}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          </li>
        ))}
      </ol>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-faint">
          {(history.data?.length ?? 0) >= 200 ? "Showing the most recent entries. " : ""}The full audit log is under Audit log.
        </p>
        <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>
          Hide history
        </Button>
      </div>
    </div>
  );
}
