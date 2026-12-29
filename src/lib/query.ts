import { focusManager, QueryClient } from "@tanstack/react-query";
import { watchActivity } from "./activity";

// Automatic refreshing pauses while nobody is using the page, and catches up when someone does.
if (typeof window !== "undefined") focusManager.setEventListener(watchActivity);

/**
 * Data is refetched when someone returns to the page and whenever a mutation
 * invalidates it, so dashboards stay current without a manual refresh.
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 5 * 60_000,
      retry: (failureCount, error) => {
        const code = (error as { code?: string } | null)?.code;
        // Just after an account is created, a read can be refused before its access is recognised.
        if (code === "42501") return failureCount < 2;
        if (code === "PGRST301" || code === "P0002" || code === "22023") return false;
        return failureCount < 1;
      },
      refetchOnWindowFocus: true,
    },
    mutations: { retry: false },
  },
});

/**
 * Query keys, grouped by the records they depend on. A mutation invalidates
 * the groups it touches; anything financial also invalidates `reports`.
 */
export const qk = {
  profile: (id: string) => ["profile", id] as const,
  staff: ["staff"] as const,
  settings: ["settings"] as const,
  siteContent: ["site-content"] as const,
  eventTypes: ["event-types"] as const,
  packages: ["event-packages"] as const,
  menu: ["menu"] as const,
  gallery: ["gallery"] as const,
  testimonials: ["testimonials"] as const,
  announcements: ["announcements"] as const,
  customers: ["customers"] as const,
  bookings: ["bookings"] as const,
  sales: ["sales"] as const,
  payments: ["payments"] as const,
  expenses: ["expenses"] as const,
  reports: ["reports"] as const,
  notifications: ["notifications"] as const,
  audit: ["audit"] as const,
  timeClock: ["time-clock"] as const,
};

/** Everything that changes when money or a reservation changes. */
export function invalidateFinancials(): Promise<void[]> {
  return Promise.all(
    [qk.sales, qk.payments, qk.bookings, qk.customers, qk.reports, qk.notifications].map((queryKey) =>
      queryClient.invalidateQueries({ queryKey }),
    ),
  );
}
