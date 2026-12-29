import * as React from "react";
import { Link, useSearchParams } from "react-router";
import { DateRangeFilter, useDateRangeParam } from "@/components/admin/DateRangeFilter";
import { FilterBar, PageHeader } from "@/components/admin/PageHeader";
import { Button } from "@/components/ui/button";
import { Sheet, SheetBody, SheetContent, SheetHeader } from "@/components/ui/dialog";
import {
  Badge,
  type BadgeProps,
  Card,
  DescriptionItem,
  DescriptionList,
  EmptyState,
  ErrorState,
  Pagination,
  Table,
  TableSkeleton,
  TD,
  TH,
  THead,
  TR,
} from "@/components/ui/display";
import { SearchInput, Select } from "@/components/ui/input";
import { type AuditAction, type AuditFilters, useAuditLog, useStaff } from "@/features/staff/api";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { PAGE_SIZE } from "@/lib/constants";
import { formatDate, formatDateTime, formatTime } from "@/lib/dates";
import { formatPeso } from "@/lib/money";
import type { AuditLog } from "@/types/domain";
import { displayUsername } from "@/lib/usernames";

// ---------------------------------------------------------------------------
// Names people recognise
// ---------------------------------------------------------------------------

const recordTypes: Record<string, string> = {
  bookings: "Reservation",
  sales: "Sale",
  sale_items: "Sale item",
  payments: "Payment",
  expenses: "Expense",
  customers: "Customer",
  products: "Menu item",
  product_categories: "Menu category",
  event_types: "Event type",
  event_packages: "Event package",
  site_content: "Website text",
  gallery_images: "Gallery photo",
  testimonials: "Testimonial",
  announcements: "Announcement",
  business_settings: "Business settings",
  profiles: "Staff account",
  sample_data: "Sample data",
  staff_members: "Time clock staff",
  staff_shifts: "Staff shift",
  time_clock_settings: "Time clock settings",
};

function recordTypeLabel(table: string): string {
  return recordTypes[table] ?? sentenceCase(table);
}

const actionLabels: Record<AuditAction, string> = { insert: "Created", update: "Updated", delete: "Deleted" };
const actionTones: Record<AuditAction, BadgeProps["tone"]> = { insert: "success", update: "info", delete: "danger" };

const fieldLabels: Record<string, string> = {
  full_name: "Name",
  clock_in: "Clock in",
  clock_out: "Clock out",
  correction_reason: "Reason for correcting",
  reason_removed: "Reason for deleting",
  on_time_clock: "On the time clock",
  pin: "PIN",
  cut_off_start: "First cut-off day",
  approved_at: "Approved on",
  is_active: "Can sign in",
  is_published: "Published",
  is_sample: "Sample record",
  sort_order: "Position",
  image_url: "Image",
  secondary_image_url: "Second image",
  logo_url: "Logo",
  quoted_total: "Quoted total",
  deposit_required: "Deposit required",
  amount_paid: "Amount paid",
  amount_refunded: "Amount refunded",
  balance_due: "Balance due",
  discount_amount: "Discount",
  discount_value: "Discount value",
  discount_type: "Discount type",
  unit_price: "Unit price",
  line_total: "Line total",
  guest_count: "Guests",
  event_date: "Event date",
  start_time: "Start time",
  end_time: "End time",
  sale_date: "Sale date",
  expense_date: "Expense date",
  paid_at: "Paid on",
  voided_at: "Voided on",
  void_reason: "Reason for voiding",
  cancelled_reason: "Reason for cancelling",
  reference_no: "Reference number",
  payment_method: "Payment method",
  special_requests: "Special requests",
  contact_name: "Contact name",
  contact_phone: "Contact number",
  contact_email: "Contact email",
  phone: "Contact number",
  tin: "TIN",
  legal_name: "Registered name",
  map_url: "Map link",
  facebook_url: "Facebook page",
  instagram_url: "Instagram profile",
  opening_hours: "Opening hours",
  reservations_enabled: "Accepting reservation requests",
  reservation_notice: "Reservation notice",
  receipt_footer: "Receipt footer",
  sample_data_loaded: "Sample data loaded",
  author_name: "Name",
  author_detail: "Detail",
  starts_on: "First day",
  ends_on: "Last day",
  link_url: "Link",
  link_label: "Link wording",
  min_guests: "Minimum guests",
  max_guests: "Maximum guests",
  price_basis: "Price basis",
  customer_id: "Customer",
  category_id: "Category",
  event_type_id: "Event type",
  package_id: "Package",
  product_id: "Menu item",
  sale_id: "Sale",
  booking_id: "Reservation",
  primary_label: "First button",
  secondary_label: "Second button",
  story_heading: "Story heading",
  philosophy_heading: "Philosophy heading",
  dining_heading: "Dining heading",
};

function sentenceCase(key: string): string {
  const words = key.replace(/_/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function fieldLabel(path: string): string {
  return path
    .split(".")
    .map((part) => fieldLabels[part] ?? sentenceCase(part))
    .join(" › ");
}

/** Website pages are recorded by their content key; this says which part of the website it is. */
const contentKeyLabels: Record<string, string> = {
  home_hero: "Homepage opening",
  home_intro: "Homepage introduction",
  about: "About page",
  events_intro: "Events page introduction",
  dining_intro: "Dining page introduction",
  gallery_intro: "Gallery page introduction",
  contact_intro: "Contact page introduction",
};

function recordLabel(log: AuditLog): string {
  if (log.table_name === "site_content") return contentKeyLabels[log.record_id] ?? log.record_label ?? log.record_id;
  if (log.table_name === "business_settings") return "Business settings";
  return log.record_label?.trim() || "Untitled record";
}

// ---------------------------------------------------------------------------
// Values
// ---------------------------------------------------------------------------

const moneyFields = new Set([
  "price",
  "quoted_total",
  "deposit_required",
  "amount_paid",
  "subtotal",
  "discount_amount",
  "total",
  "amount_refunded",
  "balance_due",
  "unit_price",
  "line_total",
  "amount",
]);

const hiddenOnCreateOrDelete = new Set(["id", "created_at", "updated_at", "created_by", "updated_by", "last_seen_at"]);

function lastSegment(path: string): string {
  const parts = path.split(".");
  return parts[parts.length - 1];
}

function isEmptyValue(value: unknown): boolean {
  return value === null || value === undefined || value === "" || (Array.isArray(value) && value.length === 0);
}

function AuditValue({ path, value }: { path: string; value: unknown }) {
  const field = lastSegment(path);
  if (isEmptyValue(value)) return <span className="text-faint">Empty</span>;
  if (typeof value === "boolean") return <>{value ? "Yes" : "No"}</>;
  if (moneyFields.has(field) && (typeof value === "number" || (typeof value === "string" && value.trim() !== "" && !Number.isNaN(Number(value))))) {
    return <span className="tnum">{formatPeso(value)}</span>;
  }
  if (typeof value === "number") return <span className="tnum">{value.toLocaleString("en-PH")}</span>;
  if (typeof value === "string") {
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return <>{formatDate(value)}</>;
    if (/^\d{4}-\d{2}-\d{2}T/.test(value)) return <>{formatDateTime(value)}</>;
    if (/^\d{2}:\d{2}(:\d{2})?$/.test(value)) return <>{formatTime(value)}</>;
    return <span className="whitespace-pre-wrap break-words">{value}</span>;
  }
  if (Array.isArray(value) && value.every((item) => item === null || typeof item !== "object")) {
    return <span className="break-words">{value.map((item) => String(item)).join(", ")}</span>;
  }
  // Lists of rows, such as opening hours or highlights, read best one per line.
  if (Array.isArray(value)) {
    return (
      <ul className="space-y-1">
        {value.map((item, index) => (
          <li key={index} className="break-words">
            {item && typeof item === "object"
              ? Object.values(item as Record<string, unknown>)
                  .filter((part) => !isEmptyValue(part))
                  .map((part) => String(part))
                  .join(" · ")
              : String(item)}
          </li>
        ))}
      </ul>
    );
  }
  return (
    <pre className="scrollbar-quiet max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-xs bg-sand px-2 py-1.5 font-mono text-xs">
      {JSON.stringify(value, null, 2)}
    </pre>
  );
}

interface ChangeRow {
  path: string;
  before: unknown;
  after: unknown;
}

/** Spreads plain objects (website text is stored as one object) into one row per inner field. */
function flatten(data: Record<string, unknown> | null, prefix = ""): Map<string, unknown> {
  const out = new Map<string, unknown>();
  for (const [key, value] of Object.entries(data ?? {})) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === "object" && !Array.isArray(value)) {
      for (const [innerPath, innerValue] of flatten(value as Record<string, unknown>, path)) out.set(innerPath, innerValue);
    } else {
      out.set(path, value);
    }
  }
  return out;
}

function sameValue(a: unknown, b: unknown): boolean {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

function changeRows(log: AuditLog): ChangeRow[] {
  const before = flatten(log.old_data);
  const after = flatten(log.new_data);
  // Website text keeps everything under "content"; drop that prefix from the field names.
  const tidy = (path: string) => (log.table_name === "site_content" ? path.replace(/^content\./, "") : path);

  if (log.action === "update") {
    const paths = new Set([...before.keys(), ...after.keys()]);
    return [...paths]
      .filter((path) => !sameValue(before.get(path), after.get(path)))
      .map((path) => ({ path: tidy(path), before: before.get(path), after: after.get(path) }));
  }
  const source = log.action === "insert" ? after : before;
  return [...source.entries()]
    .filter(([path, value]) => !hiddenOnCreateOrDelete.has(lastSegment(path)) && !isEmptyValue(value))
    .map(([path, value]) => ({
      path: tidy(path),
      before: log.action === "delete" ? value : undefined,
      after: log.action === "insert" ? value : undefined,
    }));
}

function changeSummary(log: AuditLog): string {
  if (log.table_name === "sample_data") return log.record_label ?? "";
  if (log.action !== "update") return "";
  const fields = (log.changed_fields ?? []).filter((field) => field !== "content");
  if (log.table_name === "site_content") return "Wording or images";
  if (fields.length === 0) return "";
  const labels = fields.map(fieldLabel);
  return labels.length <= 3 ? labels.join(", ") : `${labels.slice(0, 3).join(", ")} and ${labels.length - 3} more`;
}

/** Where the record can be opened in the dashboard, while it still exists. */
function recordLink(log: AuditLog): { to: string; label: string } | null {
  const data = (log.new_data ?? log.old_data ?? {}) as Record<string, unknown>;
  const gone = log.action === "delete";
  const sectionFor: Record<string, string> = {
    home_hero: "homepage",
    home_intro: "homepage",
    about: "about",
  };
  switch (log.table_name) {
    case "bookings":
      return gone ? null : { to: `/admin/reservations/${log.record_id}`, label: "Open the reservation" };
    case "sales":
      return gone ? null : { to: `/admin/sales/${log.record_id}`, label: "Open the sale" };
    case "customers":
      return gone ? null : { to: `/admin/customers/${log.record_id}`, label: "Open the customer" };
    case "sale_items":
    case "payments":
      if (typeof data.sale_id === "string") return { to: `/admin/sales/${data.sale_id}`, label: "Open the sale" };
      if (typeof data.booking_id === "string")
        return { to: `/admin/reservations/${data.booking_id}`, label: "Open the reservation" };
      return null;
    case "expenses":
      return { to: "/admin/expenses", label: "Open expenses" };
    case "products":
    case "product_categories":
      return { to: "/admin/menu", label: "Open the menu" };
    case "event_types":
    case "event_packages":
      return { to: "/admin/packages", label: "Open event packages" };
    case "site_content":
      return { to: `/admin/website/${sectionFor[log.record_id] ?? "sections"}`, label: "Open in the website editor" };
    case "gallery_images":
      return { to: "/admin/website/gallery", label: "Open the gallery" };
    case "testimonials":
      return { to: "/admin/website/testimonials", label: "Open testimonials" };
    case "announcements":
      return { to: "/admin/website/announcements", label: "Open announcements" };
    case "business_settings":
      return { to: "/admin/settings", label: "Open settings" };
    case "profiles":
      return { to: "/admin/staff", label: "Open staff" };
    case "sample_data":
      return { to: "/admin/settings#sample-data", label: "Open sample data settings" };
    default:
      return null;
  }
}

// ---------------------------------------------------------------------------
// Detail panel
// ---------------------------------------------------------------------------

function AuditDetail({ log, onOpenChange }: { log: AuditLog | null; onOpenChange: (open: boolean) => void }) {
  const rows = log ? changeRows(log) : [];
  const link = log ? recordLink(log) : null;
  const isSample = log?.table_name === "sample_data";

  return (
    <Sheet open={log !== null} onOpenChange={onOpenChange}>
      <SheetContent width="max-w-2xl">
        {log ? (
          <>
            <SheetHeader
              title={recordLabel(log)}
              description={`${recordTypeLabel(log.table_name)} ${actionLabels[log.action].toLowerCase()} ${formatDateTime(log.occurred_at, { seconds: true })}`}
            />
            <SheetBody className="space-y-6">
              <DescriptionList>
                <DescriptionItem label="Staff member">{log.actor_name ?? "Website visitor or the system"}</DescriptionItem>
                <DescriptionItem label="Action">
                  <Badge tone={actionTones[log.action]}>{actionLabels[log.action]}</Badge>
                </DescriptionItem>
                <DescriptionItem label="Record type">{recordTypeLabel(log.table_name)}</DescriptionItem>
                <DescriptionItem label="When">{formatDateTime(log.occurred_at, { seconds: true })}</DescriptionItem>
              </DescriptionList>

              {link ? (
                <Button asChild variant="outline" size="sm">
                  <Link to={link.to}>{link.label}</Link>
                </Button>
              ) : null}

              <section aria-labelledby="audit-changes-title" className="space-y-3">
                <h3 id="audit-changes-title" className="text-sm font-semibold text-charcoal">
                  {isSample
                    ? "Records affected"
                    : log.action === "update"
                      ? "What changed"
                      : log.action === "insert"
                        ? "Details when created"
                        : "Details when deleted"}
                </h3>
                {rows.length === 0 ? (
                  <p className="text-sm text-muted">No field details were recorded for this entry.</p>
                ) : log.action === "update" ? (
                  <div className="overflow-hidden rounded-sm border border-line">
                    <table className="w-full table-fixed border-collapse text-sm">
                      <thead className="border-b border-line bg-ivory">
                        <tr>
                          <th scope="col" className="w-[30%] px-3 py-2 text-left text-xs font-medium text-muted">
                            Field
                          </th>
                          <th scope="col" className="px-3 py-2 text-left text-xs font-medium text-muted">
                            Before
                          </th>
                          <th scope="col" className="px-3 py-2 text-left text-xs font-medium text-muted">
                            After
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((row) => (
                          <tr key={row.path} className="border-b border-line align-top last:border-b-0">
                            <th scope="row" className="break-words px-3 py-2.5 text-left font-medium text-charcoal">
                              {fieldLabel(row.path)}
                            </th>
                            <td className="min-w-0 px-3 py-2.5 text-muted">
                              <AuditValue path={row.path} value={row.before} />
                            </td>
                            <td className="min-w-0 px-3 py-2.5 text-charcoal">
                              <AuditValue path={row.path} value={row.after} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <dl className="divide-y divide-line rounded-sm border border-line">
                    {rows.map((row) => (
                      <div key={row.path} className="grid gap-1 px-3 py-2.5 text-sm sm:grid-cols-[30%_minmax(0,1fr)] sm:gap-3">
                        <dt className="break-words font-medium text-charcoal">{fieldLabel(row.path)}</dt>
                        <dd className="min-w-0 text-charcoal">
                          <AuditValue path={row.path} value={log.action === "insert" ? row.after : row.before} />
                        </dd>
                      </div>
                    ))}
                  </dl>
                )}
              </section>
            </SheetBody>
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

const actionOptions: AuditAction[] = ["insert", "update", "delete"];

export default function AuditPage() {
  const [params, setParams] = useSearchParams();
  const [range, setRange] = useDateRangeParam("last30");
  const staff = useStaff();

  const table = params.get("table");
  const actionParam = params.get("action");
  const action = actionOptions.includes(actionParam as AuditAction) ? (actionParam as AuditAction) : null;
  const actor = params.get("actor");
  const q = params.get("q") ?? "";
  const page = Math.max(0, Number.parseInt(params.get("page") ?? "1", 10) - 1 || 0);

  const setParam = React.useCallback(
    (key: string, value: string | null) => {
      setParams(
        (previous) => {
          const next = new URLSearchParams(previous);
          if (value) next.set(key, value);
          else next.delete(key);
          if (key !== "page") next.delete("page");
          return next;
        },
        { replace: key !== "page" },
      );
    },
    [setParams],
  );

  // The search box updates the address after typing pauses.
  const [search, setSearch] = React.useState(q);
  const debounced = useDebouncedValue(search, 350);
  const latestQ = React.useRef(q);
  latestQ.current = q;
  // Runs only when the typed text settles, so clearing the filters is not undone by a stale value.
  React.useEffect(() => {
    if (debounced.trim() !== latestQ.current) setParam("q", debounced.trim() || null);
  }, [debounced, setParam]);
  React.useEffect(() => {
    setSearch((current) => (current.trim() === q ? current : q));
  }, [q]);

  const filters: AuditFilters = {
    from: range.range.from,
    to: range.range.to,
    table,
    action,
    actor,
    search: q,
    page,
    pageSize: PAGE_SIZE,
  };
  const log = useAuditLog(filters);
  const [open, setOpen] = React.useState<AuditLog | null>(null);

  const filtered = Boolean(table || action || actor || q);
  const rows = log.data?.rows ?? [];
  const total = log.data?.total ?? 0;

  return (
    <>
      <PageHeader
        title="Audit log"
        description="Every change to business records, settings and website content: who made it, when, and what it changed."
      />

      <FilterBar>
        <DateRangeFilter value={range} onChange={setRange} />
        <label className="w-full sm:w-auto">
          <span className="sr-only">Record type</span>
          <Select value={table ?? ""} onChange={(e) => setParam("table", e.target.value || null)} className="sm:w-48">
            <option value="">All record types</option>
            {Object.entries(recordTypes)
              .sort((a, b) => a[1].localeCompare(b[1]))
              .map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
          </Select>
        </label>
        <label className="w-full sm:w-auto">
          <span className="sr-only">Action</span>
          <Select value={action ?? ""} onChange={(e) => setParam("action", e.target.value || null)} className="sm:w-40">
            <option value="">All actions</option>
            {actionOptions.map((value) => (
              <option key={value} value={value}>
                {actionLabels[value]}
              </option>
            ))}
          </Select>
        </label>
        <label className="w-full sm:w-auto">
          <span className="sr-only">Staff member</span>
          <Select value={actor ?? ""} onChange={(e) => setParam("actor", e.target.value || null)} className="sm:w-52">
            <option value="">Everyone</option>
            <option value="system">Website visitors and the system</option>
            {(staff.data ?? []).map((member) => (
              <option key={member.id} value={member.id}>
                {member.full_name || displayUsername(member.email)}
              </option>
            ))}
          </Select>
        </label>
        <SearchInput
          value={search}
          onValueChange={setSearch}
          placeholder="Search by record name"
          aria-label="Search by record name"
          className="w-full sm:w-64"
        />
        {filtered ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setSearch("");
              setParams(
                (previous) => {
                  const next = new URLSearchParams(previous);
                  for (const key of ["table", "action", "actor", "q", "page"]) next.delete(key);
                  return next;
                },
                { replace: true },
              );
            }}
          >
            Clear filters
          </Button>
        ) : null}
      </FilterBar>

      <Card>
        {log.isPending ? (
          <TableSkeleton rows={8} columns={5} />
        ) : log.isError ? (
          <ErrorState title="The audit log could not be loaded" error={log.error} onRetry={() => void log.refetch()} />
        ) : rows.length === 0 ? (
          <EmptyState
            title={filtered ? "No changes match these filters" : "No changes in this period"}
            description={
              filtered
                ? "Try a longer period, or clear the filters."
                : "Changes appear here as soon as staff create, edit or delete records."
            }
          />
        ) : (
          <div aria-busy={log.isFetching}>
            <Table>
              <THead>
                <tr>
                  <TH>When</TH>
                  <TH>Staff member</TH>
                  <TH>Action</TH>
                  <TH>Record</TH>
                  <TH>Changed</TH>
                </tr>
              </THead>
              <tbody>
                {rows.map((entry) => (
                  <TR key={entry.id} interactive onClick={() => setOpen(entry)}>
                    <TD className="tnum whitespace-nowrap text-muted">{formatDateTime(entry.occurred_at)}</TD>
                    <TD className="whitespace-nowrap">
                      {entry.actor_name ?? <span className="text-muted">Website or system</span>}
                    </TD>
                    <TD>
                      <Badge tone={actionTones[entry.action]}>{actionLabels[entry.action]}</Badge>
                    </TD>
                    <TD className="min-w-48">
                      <button
                        type="button"
                        className="text-left font-medium text-charcoal underline-offset-2 hover:underline"
                        onClick={(event) => {
                          event.stopPropagation();
                          setOpen(entry);
                        }}
                      >
                        {recordLabel(entry)}
                      </button>
                      <span className="block text-xs text-muted">{recordTypeLabel(entry.table_name)}</span>
                    </TD>
                    <TD className="min-w-40 text-muted">{changeSummary(entry)}</TD>
                  </TR>
                ))}
              </tbody>
            </Table>
            <Pagination
              page={page}
              pageSize={PAGE_SIZE}
              total={total}
              noun="changes"
              onPageChange={(next) => setParam("page", next > 0 ? String(next + 1) : null)}
              className="border-t border-line"
            />
          </div>
        )}
      </Card>

      <AuditDetail log={open} onOpenChange={(next) => (next ? undefined : setOpen(null))} />
    </>
  );
}
