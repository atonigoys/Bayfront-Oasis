import { BUSINESS_TIME_ZONE } from "@/lib/dates";

/**
 * What each financial figure counts. The wording matches the reporting
 * functions in the database, and is shown beside the figures it explains.
 */
export const definitions = {
  grossRevenue:
    "Gross revenue is the total of the sales dated in the period, after discounts. Voided transactions are left out. It is what was sold, whether or not it has been paid.",
  collected:
    "Collected is money actually received in the period, counted on the date it was received. It includes deposits paid on reservations.",
  outstanding: "Outstanding is the unpaid balance on sales.",
  refunds: "Refunds are money returned to customers in the period.",
  expenses: "Expenses are the operating expenses recorded for the period.",
  netProfit:
    "Estimated net profit is gross revenue less refunds and expenses. It is an estimate from the records entered here, not an accounting statement.",
  revenueVsCollected:
    "Revenue counts a sale on the date of the sale. Collections count a payment on the date the money came in. A sale made today and paid next week adds to today's revenue and next week's collections.",
} as const;

/** Short forms for tile captions. */
export const captions = {
  grossRevenue: "Sales dated in the period, after discounts. What was sold.",
  collected: "Money received in the period, including reservation deposits.",
  outstanding: "Unpaid balance on the sales dated in the period.",
  refunds: "Money returned to customers in the period.",
  expenses: "Operating expenses recorded for the period.",
  netProfit: "Estimate: gross revenue − refunds − expenses.",
} as const;

/** "5:32 PM" in Manila time, for "Updated …" stamps. */
export function formatClock(instant: number | Date): string {
  return new Intl.DateTimeFormat("en-PH", {
    timeZone: BUSINESS_TIME_ZONE,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(instant);
}
