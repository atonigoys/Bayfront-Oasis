import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Paperclip, Pencil, Plus, Trash2 } from "lucide-react";
import * as React from "react";
import { Link, useSearchParams } from "react-router";
import { toast } from "sonner";
import { DateRangeFilter, rangeSelectionLabel, useDateRangeParam } from "@/components/admin/DateRangeFilter";
import { FilterBar, PageHeader } from "@/components/admin/PageHeader";
import { StatTile } from "@/components/admin/StatTile";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import {
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  ErrorState,
  Pagination,
  SampleBadge,
  Table,
  TableSkeleton,
  TD,
  TFoot,
  TH,
  THead,
  TR,
} from "@/components/ui/display";
import { SearchInput, Select } from "@/components/ui/input";
import { Tooltip } from "@/components/ui/menus";
import {
  deleteExpense,
  type ExpenseFilters,
  fetchExpensePage,
  fetchExpenseSummary,
  invalidateExpenses,
  removeReceipt,
} from "@/features/expenses/api";
import { ExpenseDialog } from "@/features/expenses/ExpenseDialog";
import { type ReceiptDocument, ReceiptViewer } from "@/features/expenses/ReceiptViewer";
import { RankedBars, ViewToggle } from "@/features/menu/RankedBars";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { expenseCategories, expenseCategoryLabels, measureColors, PAGE_SIZE, paymentMethodLabels, paymentMethods } from "@/lib/constants";
import { formatDate, formatDateRange } from "@/lib/dates";
import { formatNumber, formatPercent, formatPeso, fromCentavos, toCentavos } from "@/lib/money";
import { qk } from "@/lib/query";
import { cn, plural } from "@/lib/utils";
import type { Expense, ExpenseCategory, PaymentMethod } from "@/types/domain";

/** Operational expenses: record, categorise, attach documents, filter and total. Administrators only. */
export default function ExpensesPage() {
  const [params, setParams] = useSearchParams();
  const [selection, setSelection] = useDateRangeParam("thisMonth");

  const categoryParam = params.get("category");
  const methodParam = params.get("method");
  const category = (expenseCategories as string[]).includes(categoryParam ?? "") ? (categoryParam as ExpenseCategory) : null;
  const method = (paymentMethods as string[]).includes(methodParam ?? "") ? (methodParam as PaymentMethod) : null;
  const search = params.get("q") ?? "";
  const page = Math.max(0, Number.parseInt(params.get("page") ?? "1", 10) - 1 || 0);

  /** Changes filters in the URL. Any change other than the page itself returns to the first page. */
  const updateParams = React.useCallback(
    (changes: Record<string, string | null>) => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (!("page" in changes)) next.delete("page");
          for (const [key, value] of Object.entries(changes)) {
            if (value === null || value === "") next.delete(key);
            else next.set(key, value);
          }
          return next;
        },
        { replace: true },
      );
    },
    [setParams],
  );

  // The search box types freely; the URL (and the query) follow once typing pauses.
  const [searchText, setSearchText] = React.useState(search);
  const debouncedSearch = useDebouncedValue(searchText, 300);
  React.useEffect(() => {
    const term = debouncedSearch.trim();
    if (term !== search) updateParams({ q: term || null });
    // Only a change in what was typed should write to the URL.
  }, [debouncedSearch]);

  const filters = React.useMemo<ExpenseFilters>(
    () => ({ from: selection.range.from, to: selection.range.to, category, method, search }),
    [selection.range.from, selection.range.to, category, method, search],
  );
  const narrowed = category !== null || method !== null || search !== "";

  const list = useQuery({
    queryKey: [...qk.expenses, "list", filters, page],
    queryFn: () => fetchExpensePage(filters, page),
    placeholderData: keepPreviousData,
  });
  const summary = useQuery({
    queryKey: [...qk.expenses, "summary", filters],
    queryFn: () => fetchExpenseSummary(filters),
    placeholderData: keepPreviousData,
  });

  // A page past the end (rows were deleted, or the link is old) returns to the first page.
  const outOfRange = list.data?.outOfRange === true || (list.data?.rows.length === 0 && (list.data?.total ?? 0) > 0);
  React.useEffect(() => {
    if (outOfRange && page > 0) updateParams({ page: null });
  }, [outOfRange, page, updateParams]);

  const [dialog, setDialog] = React.useState<{ open: boolean; expense: Expense | null }>({ open: false, expense: null });
  const [toDelete, setToDelete] = React.useState<Expense | null>(null);
  const [view, setView] = React.useState<"chart" | "table">("chart");
  const [receipt, setReceipt] = React.useState<{ open: boolean; document: ReceiptDocument | null }>({ open: false, document: null });

  const rows = list.data?.rows ?? [];
  const total = list.data?.total ?? 0;
  const pageTotal = fromCentavos(rows.reduce((sum, row) => sum + toCentavos(row.amount), 0));
  const periodText = formatDateRange(selection.range.from, selection.range.to);
  const spent = (summary.data?.categories ?? []).filter((c) => c.amount > 0).sort((a, b) => b.amount - a.amount);
  const summaryTotal = summary.data?.total ?? 0;

  function clearFilters() {
    setSearchText("");
    updateParams({ category: null, method: null, q: null });
  }

  return (
    <>
      <PageHeader
        title="Expenses"
        description="What the business pays out, by date and category, with the receipt or invoice attached."
        actions={
          <Button onClick={() => setDialog({ open: true, expense: null })}>
            <Plus aria-hidden />
            Record expense
          </Button>
        }
      />

      <FilterBar>
        <DateRangeFilter value={selection} onChange={setSelection} />
        <div className="w-full sm:w-56">
          <Select value={category ?? ""} onChange={(e) => updateParams({ category: e.target.value || null })} aria-label="Category">
            <option value="">All categories</option>
            {expenseCategories.map((c) => (
              <option key={c} value={c}>
                {expenseCategoryLabels[c]}
              </option>
            ))}
          </Select>
        </div>
        <div className="w-full sm:w-44">
          <Select value={method ?? ""} onChange={(e) => updateParams({ method: e.target.value || null })} aria-label="Payment method">
            <option value="">Any payment method</option>
            {paymentMethods.map((m) => (
              <option key={m} value={m}>
                {paymentMethodLabels[m]}
              </option>
            ))}
          </Select>
        </div>
        <SearchInput
          value={searchText}
          onValueChange={setSearchText}
          placeholder="Description, payee or reference"
          aria-label="Search expenses"
          className="w-full sm:w-72"
        />
        {narrowed ? (
          <Button variant="ghost" size="sm" onClick={clearFilters}>
            Clear filters
          </Button>
        ) : null}
      </FilterBar>

      {summary.isError ? (
        <Card className="mb-5">
          <ErrorState error={summary.error} onRetry={() => void summary.refetch()} title="The summary could not be loaded" />
        </Card>
      ) : (
        <div
          className={cn(
            "mb-5 grid gap-5 transition-opacity lg:grid-cols-[19rem_minmax(0,1fr)]",
            summary.isPlaceholderData && "opacity-60",
          )}
        >
          <StatTile
            emphasis
            loading={summary.isPending}
            label={narrowed ? "Total of the expenses shown" : "Total expenses"}
            value={formatPeso(summaryTotal)}
            hint={
              <>
                {plural(summary.data?.count ?? 0, "entry", "entries")} dated {periodText}
                {narrowed ? ", matching the filters" : ""}.
              </>
            }
            className="self-start"
          />
          <Card>
            <CardHeader
              title="By category"
              description={`${rangeSelectionLabel(selection)}${category ? ` · ${expenseCategoryLabels[category]} only` : ""}`}
              action={<ViewToggle value={view} onChange={setView} label="Expenses by category" />}
            />
            <CardBody>
              {summary.isPending ? (
                <TableSkeleton rows={4} columns={3} />
              ) : view === "chart" ? (
                spent.length === 0 ? (
                  <p className="py-6 text-sm text-muted">Nothing was spent in this view, so there is no breakdown to show.</p>
                ) : (
                  <RankedBars
                    label="Expenses by category"
                    color={measureColors.expenses}
                    items={spent.map((c) => ({
                      key: c.category,
                      label: expenseCategoryLabels[c.category],
                      note: plural(c.count, "entry", "entries"),
                      value: c.amount,
                      valueText: formatPeso(c.amount),
                      detail: summaryTotal > 0 ? formatPercent(c.amount / summaryTotal) : undefined,
                      tooltip: (
                        <>
                          {expenseCategoryLabels[c.category]}: {formatPeso(c.amount)} across {plural(c.count, "entry", "entries")}
                          {summaryTotal > 0 ? `, ${formatPercent(c.amount / summaryTotal)} of the total` : ""}
                        </>
                      ),
                    }))}
                  />
                )
              ) : (
                <Table>
                  <THead>
                    <tr>
                      <TH>Category</TH>
                      <TH numeric>Entries</TH>
                      <TH numeric>Amount</TH>
                      <TH numeric>Share</TH>
                    </tr>
                  </THead>
                  <tbody>
                    {(summary.data?.categories ?? [])
                      .slice()
                      .sort((a, b) => b.amount - a.amount)
                      .map((c) => (
                        <TR key={c.category}>
                          <TD className={cn("font-medium", c.amount === 0 && "font-normal text-muted")}>{expenseCategoryLabels[c.category]}</TD>
                          <TD numeric className={cn(c.count === 0 && "text-muted")}>
                            {formatNumber(c.count)}
                          </TD>
                          <TD numeric className={cn("font-medium", c.amount === 0 && "font-normal text-muted")}>
                            {formatPeso(c.amount)}
                          </TD>
                          <TD numeric className="text-muted">
                            {summaryTotal > 0 ? formatPercent(c.amount / summaryTotal) : "—"}
                          </TD>
                        </TR>
                      ))}
                  </tbody>
                  <TFoot>
                    <tr>
                      <TD>Total</TD>
                      <TD numeric>{formatNumber(summary.data?.count ?? 0)}</TD>
                      <TD numeric>{formatPeso(summaryTotal)}</TD>
                      <TD numeric>{summaryTotal > 0 ? "100%" : "—"}</TD>
                    </tr>
                  </TFoot>
                </Table>
              )}
            </CardBody>
          </Card>
        </div>
      )}

      <Card>
        {list.isPending ? (
          <TableSkeleton rows={8} columns={6} />
        ) : list.isError ? (
          <ErrorState error={list.error} onRetry={() => void list.refetch()} />
        ) : total === 0 ? (
          narrowed ? (
            <EmptyState
              title="No expenses match these filters"
              description={`Nothing dated ${periodText} matches the category, payment method or search you chose.`}
              action={
                <Button variant="outline" onClick={clearFilters}>
                  Clear filters
                </Button>
              }
            />
          ) : (
            <EmptyState
              title="No expenses recorded for this period"
              description={`Nothing is dated ${periodText}. Record an expense, or choose a different period above.`}
              action={
                <Button onClick={() => setDialog({ open: true, expense: null })}>
                  <Plus aria-hidden />
                  Record expense
                </Button>
              }
            />
          )
        ) : (
          <div className={cn("transition-opacity", list.isPlaceholderData && "opacity-60")}>
            <Table>
              <THead>
                <tr>
                  <TH className="w-28">Date</TH>
                  <TH>Description</TH>
                  <TH>Paid to</TH>
                  <TH>Category</TH>
                  <TH>Paid by</TH>
                  <TH>Document</TH>
                  <TH numeric>Amount</TH>
                  <TH className="w-20">
                    <span className="sr-only">Actions</span>
                  </TH>
                </tr>
              </THead>
              <tbody>
                {rows.map((expense) => (
                  <TR key={expense.id}>
                    <TD className="tnum whitespace-nowrap text-muted">{formatDate(expense.expense_date)}</TD>
                    <TD>
                      <div className="min-w-48 max-w-md">
                        <button
                          type="button"
                          onClick={() => setDialog({ open: true, expense })}
                          className="text-left font-medium text-charcoal underline-offset-4 hover:underline"
                        >
                          {expense.description}
                        </button>
                        {expense.is_sample ? <SampleBadge className="ml-2 align-middle" /> : null}
                        {expense.notes ? <p className="line-clamp-1 text-[13px] text-muted">{expense.notes}</p> : null}
                      </div>
                    </TD>
                    <TD>{expense.payee ?? <span className="text-faint">—</span>}</TD>
                    <TD className="whitespace-nowrap">{expenseCategoryLabels[expense.category]}</TD>
                    <TD className="whitespace-nowrap">
                      {paymentMethodLabels[expense.payment_method]}
                      {expense.reference_no ? <span className="block text-xs text-muted">Ref. {expense.reference_no}</span> : null}
                    </TD>
                    <TD>
                      {expense.receipt_path ? (
                        <Button
                          variant="link"
                          size="sm"
                          className="max-w-40"
                          onClick={() =>
                            setReceipt({ open: true, document: { path: expense.receipt_path as string, name: expense.receipt_name } })
                          }
                          title={expense.receipt_name ?? undefined}
                        >
                          <Paperclip aria-hidden />
                          <span className="truncate">View</span>
                          <span className="sr-only">document for {expense.description}</span>
                        </Button>
                      ) : (
                        <span className="text-faint">None</span>
                      )}
                    </TD>
                    <TD numeric className="font-medium">
                      {formatPeso(expense.amount)}
                    </TD>
                    <TD>
                      <div className="flex justify-end gap-0.5">
                        <Tooltip label="Edit">
                          <Button variant="ghost" size="icon-sm" onClick={() => setDialog({ open: true, expense })} aria-label={`Edit ${expense.description}`}>
                            <Pencil aria-hidden />
                          </Button>
                        </Tooltip>
                        <Tooltip label="Delete">
                          <Button variant="ghost" size="icon-sm" onClick={() => setToDelete(expense)} aria-label={`Delete ${expense.description}`}>
                            <Trash2 aria-hidden />
                          </Button>
                        </Tooltip>
                      </div>
                    </TD>
                  </TR>
                ))}
              </tbody>
              <TFoot>
                <tr>
                  <TD colSpan={6}>{total > rows.length ? `The ${plural(rows.length, "entry", "entries")} on this page` : `Total of ${plural(rows.length, "entry", "entries")}`}</TD>
                  <TD numeric>{formatPeso(pageTotal)}</TD>
                  <TD />
                </tr>
                {total > rows.length ? (
                  <tr>
                    <TD colSpan={6} className="font-normal text-muted">
                      All {plural(total, "entry", "entries")} in this view
                    </TD>
                    <TD numeric className="font-normal">
                      {summary.data && !summary.isPlaceholderData ? formatPeso(summary.data.total) : "…"}
                    </TD>
                    <TD />
                  </tr>
                ) : null}
              </TFoot>
            </Table>
            <Pagination
              page={page}
              pageSize={PAGE_SIZE}
              total={total}
              onPageChange={(next) => updateParams({ page: next > 0 ? String(next + 1) : null })}
              noun="expenses"
              className="border-t border-line"
            />
          </div>
        )}
      </Card>

      <p className="mt-4 text-[13px] leading-relaxed text-muted">
        Expenses recorded here are subtracted from revenue to estimate net profit.{" "}
        <Link to="/admin/financials" className="text-gold-deep underline-offset-4 hover:underline">
          See financial performance
        </Link>
      </p>

      <ExpenseDialog
        open={dialog.open}
        onOpenChange={(open) => setDialog((state) => ({ ...state, open }))}
        expense={dialog.expense}
        defaultCategory={category}
      />

      <ReceiptViewer
        document={receipt.document}
        open={receipt.open}
        onOpenChange={(open) => setReceipt((state) => ({ ...state, open }))}
      />

      <ConfirmDialog
        open={toDelete !== null}
        onOpenChange={(open) => (open ? undefined : setToDelete(null))}
        title="Delete this expense?"
        description={
          toDelete ? (
            <>
              <span className="font-medium text-charcoal">{toDelete.description}</span>, {formatPeso(toDelete.amount)} on{" "}
              {formatDate(toDelete.expense_date)}, will be removed from the records and from the expense and profit
              figures.{toDelete.receipt_path ? " Its attached document is deleted too." : ""} The deletion is noted in the
              audit log, but the expense cannot be restored.
            </>
          ) : null
        }
        confirmLabel="Delete expense"
        tone="danger"
        onConfirm={async () => {
          if (!toDelete) return;
          await deleteExpense(toDelete.id);
          if (toDelete.receipt_path) {
            await removeReceipt(toDelete.receipt_path).catch((error) => {
              console.warn("The expense's document could not be deleted from storage.", error);
            });
          }
          await invalidateExpenses();
          toast.success(`The ${formatPeso(toDelete.amount)} expense was deleted.`);
        }}
      />
    </>
  );
}
