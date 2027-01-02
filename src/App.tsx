import * as React from "react";
import { createBrowserRouter, Link, Navigate, Outlet, RouterProvider, useRouteError } from "react-router";
import { AdminLayout } from "@/components/admin/AdminLayout";
import { SiteLayout } from "@/components/site/SiteLayout";
import { Button } from "@/components/ui/button";
import { LoadingBlock } from "@/components/ui/display";
import { RequireAdmin, RequireStaff } from "@/features/auth/guards";
import { getErrorMessage } from "@/lib/errors";
import { useApplyTheme } from "@/lib/theme";

/**
 * A public page, loaded when it is first needed. `ready()` loads it ahead of time: the page a
 * visitor arrives on is loaded before anything is drawn (see `pageReady`), so it appears with
 * the header in one go instead of a moment later.
 */
function sitePage(load: () => Promise<{ default: React.ComponentType }>) {
  let Loaded: React.ComponentType | null = null;
  const Lazy = React.lazy(load);
  function Page() {
    return Loaded ? <Loaded /> : <Lazy />;
  }
  Page.ready = () =>
    load().then((module) => {
      Loaded = module.default;
    });
  return Page;
}

// Public website
const HomePage = sitePage(() => import("@/pages/site/HomePage"));
const AboutPage = sitePage(() => import("@/pages/site/AboutPage"));
const EventsPage = sitePage(() => import("@/pages/site/EventsPage"));
const EventDetailPage = sitePage(() => import("@/pages/site/EventDetailPage"));
const DiningPage = sitePage(() => import("@/pages/site/DiningPage"));
const GalleryPage = sitePage(() => import("@/pages/site/GalleryPage"));
const ContactPage = sitePage(() => import("@/pages/site/ContactPage"));
const ReservePage = sitePage(() => import("@/pages/site/ReservePage"));
const ReservationStatusPage = sitePage(() => import("@/pages/site/ReservationStatusPage"));
const PoliciesPage = sitePage(() => import("@/pages/site/PoliciesPage"));
const NotFoundPage = sitePage(() => import("@/pages/site/NotFoundPage"));

const arrivalPages: Record<string, { ready: () => Promise<void> }> = {
  "/": HomePage,
  "/about": AboutPage,
  "/events": EventsPage,
  "/dining": DiningPage,
  "/gallery": GalleryPage,
  "/contact": ContactPage,
  "/reserve": ReservePage,
  "/reservation": ReservationStatusPage,
  "/policies": PoliciesPage,
};

/**
 * Settles once the public page at this address has been loaded, or after a short wait if the
 * connection is slow, and at once for the dashboard and the time clock. It never fails: a page
 * that could not be loaded here is loaded, and its error shown, in the usual way.
 */
export function pageReady(pathname: string): Promise<void> {
  const path = pathname.replace(/\/+$/, "") || "/";
  const page = arrivalPages[path] ?? (/^\/events\/[^/]+$/.test(path) ? EventDetailPage : null);
  if (!page) return Promise.resolve();
  return Promise.race([
    page.ready().catch(() => undefined),
    new Promise<void>((resolve) => window.setTimeout(resolve, 2000)),
  ]);
}

// Dashboard
const LoginPage = React.lazy(() => import("@/pages/admin/LoginPage"));
const SetupPage = React.lazy(() => import("@/pages/admin/SetupPage"));
const OverviewPage = React.lazy(() => import("@/pages/admin/OverviewPage"));
const ReservationsPage = React.lazy(() => import("@/pages/admin/reservations/ReservationsPage"));
const ReservationDetailPage = React.lazy(() => import("@/pages/admin/reservations/ReservationDetailPage"));
const SalesPage = React.lazy(() => import("@/pages/admin/sales/SalesPage"));
const SaleFormPage = React.lazy(() => import("@/pages/admin/sales/SaleFormPage"));
const SaleDetailPage = React.lazy(() => import("@/pages/admin/sales/SaleDetailPage"));
const SaleReceiptPage = React.lazy(() => import("@/pages/admin/sales/SaleReceiptPage"));
const CustomersPage = React.lazy(() => import("@/pages/admin/customers/CustomersPage"));
const CustomerDetailPage = React.lazy(() => import("@/pages/admin/customers/CustomerDetailPage"));
const MenuPage = React.lazy(() => import("@/pages/admin/MenuPage"));
const PackagesPage = React.lazy(() => import("@/pages/admin/PackagesPage"));
const NotificationsPage = React.lazy(() => import("@/pages/admin/NotificationsPage"));
const AccountPage = React.lazy(() => import("@/pages/admin/AccountPage"));
const AnalyticsPage = React.lazy(() => import("@/pages/admin/AnalyticsPage"));
const FinancialsPage = React.lazy(() => import("@/pages/admin/FinancialsPage"));
const ExpensesPage = React.lazy(() => import("@/pages/admin/ExpensesPage"));
const ReportsPage = React.lazy(() => import("@/pages/admin/ReportsPage"));
const WebsitePage = React.lazy(() => import("@/pages/admin/WebsitePage"));
const StaffPage = React.lazy(() => import("@/pages/admin/StaffPage"));
const StaffHoursPage = React.lazy(() => import("@/pages/admin/StaffHoursPage"));
const AuditPage = React.lazy(() => import("@/pages/admin/AuditPage"));
const SettingsPage = React.lazy(() => import("@/pages/admin/SettingsPage"));

// The staff tablet
const TimeClockPage = React.lazy(() => import("@/pages/TimeClockPage"));

function Suspended() {
  useApplyTheme();
  return (
    <React.Suspense fallback={<LoadingBlock className="min-h-dvh" />}>
      <Outlet />
    </React.Suspense>
  );
}

/** Shown when a page fails to load or throws while rendering. */
function RouteError() {
  const error = useRouteError();
  const stale = /dynamically imported module|Importing a module script failed|error loading dynamically/i.test(
    getErrorMessage(error),
  );
  return (
    <div className="grid min-h-dvh place-items-center bg-ivory px-6">
      <div className="max-w-md text-center">
        <h1 className="font-serif text-3xl text-espresso">
          {stale ? "This page has been updated" : "Something went wrong"}
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-muted">
          {stale
            ? "A newer version of the site is available. Reload to continue."
            : "The page could not be shown. Reload to try again; if it keeps happening, note what you were doing and tell your administrator."}
        </p>
        {!stale ? <p className="mt-3 break-words text-xs text-faint">{getErrorMessage(error)}</p> : null}
        <div className="mt-6 flex justify-center gap-3">
          <Button onClick={() => window.location.reload()}>Reload</Button>
          <Button asChild variant="outline">
            <Link to="/">Go to the website</Link>
          </Button>
        </div>
      </div>
    </div>
  );
}

const router = createBrowserRouter([
  {
    element: <Suspended />,
    errorElement: <RouteError />,
    children: [
      {
        element: <SiteLayout />,
        children: [
          { index: true, element: <HomePage /> },
          { path: "about", element: <AboutPage /> },
          { path: "events", element: <EventsPage /> },
          { path: "events/:slug", element: <EventDetailPage /> },
          { path: "dining", element: <DiningPage /> },
          { path: "gallery", element: <GalleryPage /> },
          { path: "contact", element: <ContactPage /> },
          { path: "reserve", element: <ReservePage /> },
          { path: "reservation", element: <ReservationStatusPage /> },
          { path: "policies", element: <PoliciesPage /> },
          // Each policy also has a short address that opens the page at that policy.
          { path: "reservation-policy", element: <Navigate to="/policies#reservation-policy" replace /> },
          { path: "privacy", element: <Navigate to="/policies#privacy" replace /> },
          { path: "terms", element: <Navigate to="/policies#terms" replace /> },
          { path: "*", element: <NotFoundPage /> },
        ],
      },
      { path: "time-clock", element: <TimeClockPage /> },
      { path: "admin/login", element: <LoginPage /> },
      { path: "admin/setup", element: <SetupPage /> },
      {
        path: "admin",
        element: <RequireStaff />,
        children: [
          {
            element: <AdminLayout />,
            errorElement: <RouteError />,
            children: [
              // Daily operations: every signed-in staff member
              { index: true, element: <OverviewPage /> },
              { path: "reservations", element: <ReservationsPage /> },
              { path: "reservations/:id", element: <ReservationDetailPage /> },
              { path: "sales", element: <SalesPage /> },
              { path: "sales/new", element: <SaleFormPage /> },
              { path: "sales/:id", element: <SaleDetailPage /> },
              { path: "sales/:id/edit", element: <SaleFormPage /> },
              { path: "sales/:id/receipt", element: <SaleReceiptPage /> },
              { path: "customers", element: <CustomersPage /> },
              { path: "customers/:id", element: <CustomerDetailPage /> },
              { path: "menu", element: <MenuPage /> },
              { path: "packages", element: <PackagesPage /> },
              { path: "notifications", element: <NotificationsPage /> },
              { path: "account", element: <AccountPage /> },
              // Finance and administration: administrators only
              {
                element: <RequireAdmin />,
                children: [
                  { path: "analytics", element: <AnalyticsPage /> },
                  { path: "financials", element: <FinancialsPage /> },
                  { path: "expenses", element: <ExpensesPage /> },
                  { path: "reports", element: <ReportsPage /> },
                  { path: "reports/:reportId", element: <ReportsPage /> },
                  { path: "website", element: <WebsitePage /> },
                  { path: "website/:section", element: <WebsitePage /> },
                  { path: "staff", element: <StaffPage /> },
                  { path: "hours", element: <StaffHoursPage /> },
                  { path: "audit", element: <AuditPage /> },
                  { path: "settings", element: <SettingsPage /> },
                ],
              },
              { path: "*", element: <NotFoundPage /> },
            ],
          },
        ],
      },
    ],
  },
]);

export default function App() {
  return <RouterProvider router={router} />;
}
