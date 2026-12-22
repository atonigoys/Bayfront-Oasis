import type { RangeSelection } from "@/components/admin/DateRangeFilter";
import { addDays, resolvePreset, type RangePreset, startOfWeek } from "@/lib/dates";

export type ReportId =
  | "daily-sales"
  | "weekly-sales"
  | "monthly-sales"
  | "annual-sales"
  | "event-revenue"
  | "restaurant-sales"
  | "expenses"
  | "profit-and-loss"
  | "customer-performance"
  | "payment-collection";

export interface ReportDef {
  id: ReportId;
  title: string;
  /** One sentence on what the report contains. */
  description: string;
  /** The period a report opens with. */
  defaultSelection: (today: string) => RangeSelection;
  /** In words, for the index. */
  defaultLabel: string;
}

const preset = (value: Exclude<RangePreset, "custom">) => (today: string): RangeSelection => ({
  preset: value,
  range: resolvePreset(value, today),
});

export const reports: ReportDef[] = [
  {
    id: "daily-sales",
    title: "Daily sales",
    description: "Revenue, transactions and collections for each day, with every transaction listed.",
    defaultSelection: preset("last30"),
    defaultLabel: "Opens on the last 30 days",
  },
  {
    id: "weekly-sales",
    title: "Weekly sales",
    description: "Revenue, transactions and collections for each week, Monday to Sunday.",
    defaultSelection: (today) => ({
      preset: "custom",
      range: { from: startOfWeek(addDays(today, -7 * 11)), to: today },
    }),
    defaultLabel: "Opens on the last 12 weeks",
  },
  {
    id: "monthly-sales",
    title: "Monthly sales",
    description: "Revenue, transactions and collections for each month.",
    defaultSelection: preset("thisYear"),
    defaultLabel: "Opens on this year",
  },
  {
    id: "annual-sales",
    title: "Annual sales",
    description: "Revenue, transactions and collections year by year.",
    defaultSelection: (today) => ({
      preset: "custom",
      range: { from: `${Number(today.slice(0, 4)) - 4}-01-01`, to: today },
    }),
    defaultLabel: "Opens on the last five years",
  },
  {
    id: "event-revenue",
    title: "Event revenue",
    description: "Event transactions: what was sold, collected and still owed, transaction by transaction.",
    defaultSelection: preset("thisYear"),
    defaultLabel: "Opens on this year",
  },
  {
    id: "restaurant-sales",
    title: "Restaurant sales",
    description: "Restaurant transactions and the menu items sold in them.",
    defaultSelection: preset("last30"),
    defaultLabel: "Opens on the last 30 days",
  },
  {
    id: "expenses",
    title: "Expense report",
    description: "Operating expenses by category, with every entry listed.",
    defaultSelection: preset("thisMonth"),
    defaultLabel: "Opens on this month",
  },
  {
    id: "profit-and-loss",
    title: "Profit and loss",
    description: "Gross revenue less refunds and expenses, compared with the period before.",
    defaultSelection: preset("thisMonth"),
    defaultLabel: "Opens on this month",
  },
  {
    id: "customer-performance",
    title: "Customer performance",
    description: "Spending, payments, balances and reservations for each customer.",
    defaultSelection: preset("thisYear"),
    defaultLabel: "Opens on this year",
  },
  {
    id: "payment-collection",
    title: "Payment collection",
    description: "Every payment and refund received, by method, including reservation deposits.",
    defaultSelection: preset("last30"),
    defaultLabel: "Opens on the last 30 days",
  },
];

export function findReport(id: string | undefined): ReportDef | undefined {
  return reports.find((r) => r.id === id);
}
