import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { qk } from "@/lib/query";
import {
  type CustomerFilter,
  type CustomerListParams,
  type CustomerSort,
  deleteCustomerProfile,
  fetchCustomerInsights,
  fetchCustomerSales,
  fetchCustomerSummaries,
  fetchCustomerSummary,
  isCustomerId,
} from "./api";

/**
 * Labels, URL parsers and query hooks for the dashboard's customer pages.
 * Every data call lives in ./api.ts; this file only wires those calls to
 * TanStack Query.
 */

export type {
  CustomerFilter,
  CustomerInsights,
  CustomerListParams,
  CustomerListResult,
  CustomerSaleRow,
  CustomerSalesResult,
  CustomerSort,
  TopCustomer,
} from "./api";
export { deleteCustomerProfile };

export const customerFilterLabels: Record<CustomerFilter, string> = {
  all: "All customers",
  returning: "Returning customers",
  balance: "With an outstanding balance",
};

export const customerSortLabels: Record<CustomerSort, string> = {
  recent: "Last interaction",
  spent: "Total spending",
  name: "Name",
};

export function parseCustomerFilter(value: string | null): CustomerFilter {
  return value === "returning" || value === "balance" ? value : "all";
}

export function parseCustomerSort(value: string | null): CustomerSort {
  return value === "spent" || value === "name" ? value : "recent";
}

export function useCustomerSummaries(params: CustomerListParams) {
  return useQuery({
    queryKey: [...qk.customers, "summaries", params],
    queryFn: () => fetchCustomerSummaries(params),
    placeholderData: keepPreviousData,
  });
}

export function useCustomerInsights() {
  return useQuery({ queryKey: [...qk.customers, "insights"], queryFn: fetchCustomerInsights });
}

export function useCustomerSummary(id: string | undefined) {
  return useQuery({
    queryKey: [...qk.customers, "summary", id],
    queryFn: () => fetchCustomerSummary(id as string),
    enabled: Boolean(id),
  });
}

export function useCustomerSales(customerId: string | undefined) {
  return useQuery({
    queryKey: [...qk.sales, "customer", customerId],
    queryFn: () => fetchCustomerSales(customerId as string),
    enabled: isCustomerId(customerId),
  });
}
