import { cva, type VariantProps } from "class-variance-authority";
import { ChevronLeft, ChevronRight, CircleAlert, Inbox, LoaderCircle } from "lucide-react";
import * as React from "react";
import { getErrorMessage } from "@/lib/errors";
import { cn } from "@/lib/utils";
import { Button } from "./button";

// ---------------------------------------------------------------------------
// Badge
// ---------------------------------------------------------------------------
const badgeVariants = cva(
  "inline-flex items-center gap-1.5 whitespace-nowrap rounded-xs px-2 py-0.5 text-xs font-medium leading-5",
  {
    variants: {
      tone: {
        neutral: "bg-sand text-walnut-soft",
        success: "bg-success-wash text-success",
        warning: "bg-warning-wash text-warning",
        danger: "bg-danger-wash text-danger",
        info: "bg-info-wash text-info",
        gold: "bg-gold-wash text-gold-deep",
        outline: "border border-line-strong text-muted",
      },
    },
    defaultVariants: { tone: "neutral" },
  },
);

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {
  /** A small filled dot before the label. */
  dot?: boolean;
}

export function Badge({ className, tone, dot, children, ...props }: BadgeProps) {
  return (
    <span className={cn(badgeVariants({ tone }), className)} {...props}>
      {dot ? <span className="size-1.5 rounded-full bg-current" aria-hidden /> : null}
      {children}
    </span>
  );
}

/** Marks a record from the optional sample dataset. */
export function SampleBadge({ className }: { className?: string }) {
  return (
    <Badge tone="outline" className={className} title="Part of the sample dataset. Not a real record.">
      Sample
    </Badge>
  );
}

// ---------------------------------------------------------------------------
// Card
// ---------------------------------------------------------------------------
export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("rounded-md border border-line bg-white shadow-card print-plain", className)} {...props} />;
}

export function CardHeader({
  title,
  description,
  action,
  className,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap items-start justify-between gap-x-4 gap-y-2 px-5 pt-5", className)}>
      <div className="min-w-0">
        <h2 className="text-[15px] font-semibold leading-snug text-charcoal">{title}</h2>
        {description ? <p className="mt-0.5 text-[13px] leading-snug text-muted">{description}</p> : null}
      </div>
      {action ? <div className="flex shrink-0 items-center gap-2">{action}</div> : null}
    </div>
  );
}

export function CardBody({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("p-5", className)} {...props} />;
}

// ---------------------------------------------------------------------------
// Loading
// ---------------------------------------------------------------------------
export function Spinner({ className, label = "Loading" }: { className?: string; label?: string }) {
  return (
    <span role="status" className="inline-flex items-center">
      <LoaderCircle className={cn("size-5 animate-spin text-gold-deep", className)} aria-hidden />
      <span className="sr-only">{label}</span>
    </span>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-sm bg-sand", className)} aria-hidden />;
}

/** Centered spinner for a page or panel that has nothing to show yet. */
export function LoadingBlock({ label = "Loading", className }: { label?: string; className?: string }) {
  return (
    <div className={cn("grid min-h-48 place-items-center", className)}>
      <div className="flex items-center gap-3 text-sm text-muted">
        <Spinner label={label} />
        <span aria-hidden>{label}…</span>
      </div>
    </div>
  );
}

export function TableSkeleton({ rows = 6, columns = 5 }: { rows?: number; columns?: number }) {
  return (
    <div className="divide-y divide-line" aria-hidden>
      {Array.from({ length: rows }, (_, r) => (
        <div key={r} className="flex items-center gap-4 px-4 py-3.5">
          {Array.from({ length: columns }, (_, c) => (
            <Skeleton key={c} className={cn("h-4", c === 0 ? "w-28" : "flex-1")} />
          ))}
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Empty and error states
// ---------------------------------------------------------------------------
export function EmptyState({
  title,
  description,
  action,
  className,
}: {
  title: string;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("mx-auto max-w-md px-6 py-14 text-center", className)}>
      <span
        className="mx-auto mb-4 hidden size-12 place-items-center rounded-full bg-gold-wash text-gold-deep in-data-[app=admin]:grid"
        aria-hidden
      >
        <Inbox className="size-5" strokeWidth={1.75} />
      </span>
      <p className="font-serif text-xl leading-snug text-espresso">{title}</p>
      {description ? <p className="mt-2 text-sm leading-relaxed text-muted">{description}</p> : null}
      {action ? <div className="mt-5 flex justify-center gap-2">{action}</div> : null}
    </div>
  );
}

export function ErrorState({
  error,
  onRetry,
  title = "This could not be loaded",
  className,
}: {
  error: unknown;
  onRetry?: () => void;
  title?: string;
  className?: string;
}) {
  return (
    <div role="alert" className={cn("mx-auto max-w-md px-6 py-12 text-center", className)}>
      <CircleAlert className="mx-auto size-6 text-danger" aria-hidden />
      <p className="mt-3 text-[15px] font-semibold text-charcoal">{title}</p>
      <p className="mt-1 text-sm leading-relaxed text-muted">{getErrorMessage(error)}</p>
      {onRetry ? (
        <Button variant="outline" size="sm" className="mt-4" onClick={onRetry}>
          Try again
        </Button>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Tables: quiet ledgers. Names read dark, figures align right in tabular numerals.
// ---------------------------------------------------------------------------
export function Table({ className, ...props }: React.TableHTMLAttributes<HTMLTableElement>) {
  return (
    // `relative` keeps absolutely positioned content (screen-reader labels) inside the scroller, so a wide
    // table scrolls on its own instead of widening the whole page on phones.
    <div className="scrollbar-quiet relative w-full overflow-x-auto">
      <table className={cn("w-full border-collapse text-sm", className)} {...props} />
    </div>
  );
}

export function THead({ className, ...props }: React.HTMLAttributes<HTMLTableSectionElement>) {
  return <thead className={cn("border-b border-line-strong", className)} {...props} />;
}

interface CellProps {
  /** Right-align and use tabular numerals: amounts, counts, quantities. */
  numeric?: boolean;
}

export function TH({ className, numeric, ...props }: React.ThHTMLAttributes<HTMLTableCellElement> & CellProps) {
  return (
    <th
      scope="col"
      className={cn(
        "whitespace-nowrap px-4 py-2.5 text-left text-xs font-medium text-muted",
        numeric && "text-right",
        className,
      )}
      {...props}
    />
  );
}

export function TR({ className, interactive, ...props }: React.HTMLAttributes<HTMLTableRowElement> & { interactive?: boolean }) {
  return (
    <tr
      className={cn(
        "border-b border-line last:border-b-0",
        interactive && "cursor-pointer transition-colors hover:bg-ivory",
        className,
      )}
      {...props}
    />
  );
}

export function TD({ className, numeric, ...props }: React.TdHTMLAttributes<HTMLTableCellElement> & CellProps) {
  return (
    <td
      className={cn("px-4 py-3 align-middle text-charcoal", numeric && "tnum whitespace-nowrap text-right", className)}
      {...props}
    />
  );
}

export function TFoot({ className, ...props }: React.HTMLAttributes<HTMLTableSectionElement>) {
  return <tfoot className={cn("border-t border-line-strong bg-ivory/70 font-medium", className)} {...props} />;
}

// ---------------------------------------------------------------------------
// Pagination
// ---------------------------------------------------------------------------
export function Pagination({
  page,
  pageSize,
  total,
  onPageChange,
  noun = "records",
  className,
}: {
  /** Zero-based page index. */
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
  noun?: string;
  className?: string;
}) {
  if (total <= 0) return null;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const first = page * pageSize + 1;
  const last = Math.min(total, (page + 1) * pageSize);
  return (
    <div className={cn("flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-[13px] text-muted", className)}>
      <p className="tnum">
        Showing {first.toLocaleString("en-PH")}–{last.toLocaleString("en-PH")} of {total.toLocaleString("en-PH")} {noun}
      </p>
      {pageCount > 1 ? (
        <div className="flex items-center gap-1.5">
          <Button variant="outline" size="sm" disabled={page <= 0} onClick={() => onPageChange(page - 1)}>
            <ChevronLeft aria-hidden />
            Previous
          </Button>
          <span className="tnum px-2">
            Page {page + 1} of {pageCount}
          </span>
          <Button variant="outline" size="sm" disabled={page >= pageCount - 1} onClick={() => onPageChange(page + 1)}>
            Next
            <ChevronRight aria-hidden />
          </Button>
        </div>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Description list: label and value pairs on detail pages
// ---------------------------------------------------------------------------
export function DescriptionList({ className, ...props }: React.HTMLAttributes<HTMLDListElement>) {
  return <dl className={cn("grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2", className)} {...props} />;
}

export function DescriptionItem({
  label,
  children,
  className,
}: {
  label: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("min-w-0", className)}>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-0.5 break-words text-sm text-charcoal">{children}</dd>
    </div>
  );
}
