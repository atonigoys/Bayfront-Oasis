import * as React from "react";
import { DateRangeFilter, rangeSelectionLabel, useDateRangeParam } from "@/components/admin/DateRangeFilter";
import { FilterBar } from "@/components/admin/PageHeader";
import { Card, CardBody, CardHeader, EmptyState, ErrorState, LoadingBlock, Table, TD, TFoot, TH, THead, TR } from "@/components/ui/display";
import { chartColors, productKindLabels } from "@/lib/constants";
import { formatDateRange } from "@/lib/dates";
import { formatNumber, formatPercent, formatPeso, fromCentavos, toCentavos } from "@/lib/money";
import { cn, plural } from "@/lib/utils";
import { TOP_PRODUCTS_LIMIT, useMenuCategorySales, useTopProducts } from "./api";
import { RankedBars, Segmented, ViewToggle } from "./RankedBars";

const TOP_COUNT = 10;

function sum(values: number[]): number {
  return fromCentavos(values.reduce((total, v) => total + toCentavos(v), 0));
}

/**
 * What sold, for administrators: best-selling items and sales by menu category
 * over a chosen period. Figures come from the sales records; nothing is shown
 * when there were no sales.
 */
export function MenuSales() {
  const [selection, setSelection] = useDateRangeParam("last30");
  const range = selection.range;
  const periodText = formatDateRange(range.from, range.to);

  return (
    <section aria-label="Menu sales">
      <FilterBar>
        <DateRangeFilter value={selection} onChange={setSelection} />
        <p className="text-[13px] text-muted">
          Sales dated {periodText}. Voided transactions are left out.
        </p>
      </FilterBar>
      <div className="grid gap-5 xl:grid-cols-2">
        <BestSellers from={range.from} to={range.to} periodLabel={rangeSelectionLabel(selection)} periodText={periodText} />
        <CategorySales from={range.from} to={range.to} periodText={periodText} />
      </div>
    </section>
  );
}

function BestSellers({ from, to, periodLabel, periodText }: { from: string; to: string; periodLabel: string; periodText: string }) {
  const query = useTopProducts({ from, to }, true);
  const [view, setView] = React.useState<"chart" | "table">("chart");
  const [rankBy, setRankBy] = React.useState<"revenue" | "quantity">("revenue");

  const data = query.data;
  const rows = data ?? [];
  const ranked = React.useMemo(() => {
    const sorted = (data ?? []).slice().sort((a, b) =>
      rankBy === "revenue"
        ? b.revenue - a.revenue || b.quantity - a.quantity || a.name.localeCompare(b.name)
        : b.quantity - a.quantity || b.revenue - a.revenue || a.name.localeCompare(b.name),
    );
    return sorted.slice(0, TOP_COUNT);
  }, [data, rankBy]);

  const totalRevenue = sum(rows.map((r) => r.revenue));
  const rankedRevenue = sum(ranked.map((r) => r.revenue));
  const capped = rows.length >= TOP_PRODUCTS_LIMIT;

  return (
    <Card>
      <CardHeader
        title="Best-selling items"
        description={
          rows.length > TOP_COUNT
            ? `Top ${TOP_COUNT} of ${rows.length} items sold · ${periodLabel.toLowerCase()}`
            : `${plural(rows.length, "item")} sold · ${periodLabel.toLowerCase()}`
        }
        action={
          <>
            <Segmented
              label="Rank best-selling items by"
              value={rankBy}
              onChange={setRankBy}
              options={[
                { value: "revenue", label: "Revenue" },
                { value: "quantity", label: "Quantity" },
              ]}
            />
            <ViewToggle value={view} onChange={setView} label="Best-selling items" />
          </>
        }
      />
      <CardBody className={cn("transition-opacity", query.isPlaceholderData && "opacity-60")}>
        {query.isPending ? (
          <LoadingBlock label="Loading sales" />
        ) : query.isError ? (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        ) : rows.length === 0 ? (
          <EmptyState
            title="No items sold in this period"
            description={`No sales with menu items are dated ${periodText}. Choose a longer period, or record a sale.`}
            className="py-10"
          />
        ) : view === "chart" ? (
          <RankedBars
            label={`Best-selling items by ${rankBy === "revenue" ? "revenue" : "quantity sold"}`}
            numbered
            color={chartColors.series[0]}
            items={ranked.map((row) => ({
              key: `${row.product_id ?? "custom"}:${row.name}`,
              label: row.name,
              note: row.category_name ?? "Not on the menu",
              value: rankBy === "revenue" ? row.revenue : row.quantity,
              valueText: rankBy === "revenue" ? formatPeso(row.revenue) : `${formatNumber(row.quantity, 2)} sold`,
              detail: rankBy === "revenue" ? `${formatNumber(row.quantity, 2)} sold` : formatPeso(row.revenue),
              tooltip: (
                <>
                  {row.name}: {formatNumber(row.quantity, 2)} sold on {plural(row.sale_count, "transaction")}, {formatPeso(row.revenue)}
                  {totalRevenue > 0 ? ` (${formatPercent(row.revenue / totalRevenue)} of item revenue)` : ""}
                </>
              ),
            }))}
          />
        ) : (
          <Table>
            <THead>
              <tr>
                <TH className="w-10">Rank</TH>
                <TH>Item</TH>
                <TH>Category</TH>
                <TH numeric>Quantity</TH>
                <TH numeric>Transactions</TH>
                <TH numeric>Revenue</TH>
              </tr>
            </THead>
            <tbody>
              {ranked.map((row, index) => (
                <TR key={`${row.product_id ?? "custom"}:${row.name}`}>
                  <TD className="tnum text-muted">{index + 1}</TD>
                  <TD className="font-medium">{row.name}</TD>
                  <TD className="text-muted">{row.category_name ?? "Not on the menu"}</TD>
                  <TD numeric>{formatNumber(row.quantity, 2)}</TD>
                  <TD numeric>{formatNumber(row.sale_count)}</TD>
                  <TD numeric className="font-medium">
                    {formatPeso(row.revenue)}
                  </TD>
                </TR>
              ))}
            </tbody>
            <TFoot>
              <tr>
                <TD colSpan={5} className="text-muted">
                  {rows.length > TOP_COUNT ? `The ${ranked.length} items listed` : "Total"}
                </TD>
                <TD numeric>{formatPeso(rankedRevenue)}</TD>
              </tr>
              {rows.length > TOP_COUNT ? (
                <tr>
                  <TD colSpan={5} className="font-normal text-muted">
                    All {rows.length} items sold in the period
                  </TD>
                  <TD numeric className="font-normal">
                    {formatPeso(totalRevenue)}
                  </TD>
                </tr>
              ) : null}
            </TFoot>
          </Table>
        )}
        {rows.length > 0 ? (
          <p className="mt-4 text-xs leading-relaxed text-faint">
            Revenue is each item's line total, before any discount applied to a whole transaction. Event packages are
            not counted here.
            {capped ? ` Only the ${TOP_PRODUCTS_LIMIT} highest-revenue items are loaded, so a quantity ranking may miss low-priced items.` : ""}
          </p>
        ) : null}
      </CardBody>
    </Card>
  );
}

function CategorySales({ from, to, periodText }: { from: string; to: string; periodText: string }) {
  const query = useMenuCategorySales({ from, to }, true);
  const [view, setView] = React.useState<"chart" | "table">("chart");

  const rows = query.data ?? [];
  // Lines that name a menu item belong to its category; custom lines and event packages have none.
  const onMenu = rows.filter((row) => row.category_id !== null);
  const offMenu = rows.filter((row) => row.category_id === null);
  const menuTotal = sum(onMenu.map((r) => r.revenue));
  const offMenuTotal = sum(offMenu.map((r) => r.revenue));
  const allTotal = sum([menuTotal, offMenuTotal]);

  return (
    <Card>
      <CardHeader
        title="Sales by menu category"
        description={onMenu.length > 0 ? `${formatPeso(menuTotal)} from menu items` : undefined}
        action={<ViewToggle value={view} onChange={setView} label="Sales by menu category" />}
      />
      <CardBody className={cn("transition-opacity", query.isPlaceholderData && "opacity-60")}>
        {query.isPending ? (
          <LoadingBlock label="Loading sales" />
        ) : query.isError ? (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        ) : rows.length === 0 ? (
          <EmptyState
            title="No sales in this period"
            description={`No sales are dated ${periodText}. Choose a longer period, or record a sale.`}
            className="py-10"
          />
        ) : view === "chart" ? (
          onMenu.length === 0 ? (
            <EmptyState
              title="No menu items were sold"
              description="Sales in this period used custom lines or event packages only. Switch to the table to see them."
              className="py-10"
            />
          ) : (
            <RankedBars
              label="Revenue by menu category"
              color={chartColors.series[1]}
              items={onMenu.map((row) => ({
                key: row.category_id as string,
                label: row.category_name,
                note: row.kind ? productKindLabels[row.kind] : undefined,
                value: row.revenue,
                valueText: formatPeso(row.revenue),
                detail: menuTotal > 0 ? formatPercent(row.revenue / menuTotal) : undefined,
                tooltip: (
                  <>
                    {row.category_name}: {formatNumber(row.quantity, 2)} items sold, {formatPeso(row.revenue)}
                    {menuTotal > 0 ? ` (${formatPercent(row.revenue / menuTotal)} of menu revenue)` : ""}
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
                <TH>Type</TH>
                <TH numeric>Quantity</TH>
                <TH numeric>Revenue</TH>
                <TH numeric>Share</TH>
              </tr>
            </THead>
            <tbody>
              {rows.map((row) => (
                <TR key={row.category_id ?? row.category_name}>
                  <TD className="font-medium">
                    {row.category_name}
                    {row.category_id === null ? <span className="ml-2 text-xs font-normal text-muted">not on the menu</span> : null}
                  </TD>
                  <TD className="text-muted">{row.kind ? productKindLabels[row.kind] : "—"}</TD>
                  <TD numeric>{formatNumber(row.quantity, 2)}</TD>
                  <TD numeric className="font-medium">
                    {formatPeso(row.revenue)}
                  </TD>
                  <TD numeric className="text-muted">
                    {allTotal > 0 ? formatPercent(row.revenue / allTotal) : "—"}
                  </TD>
                </TR>
              ))}
            </tbody>
            <TFoot>
              <tr>
                <TD colSpan={3} className="text-muted">
                  All lines sold in the period
                </TD>
                <TD numeric>{formatPeso(allTotal)}</TD>
                <TD numeric>{allTotal > 0 ? "100%" : "—"}</TD>
              </tr>
            </TFoot>
          </Table>
        )}
        {rows.length > 0 && view === "chart" && offMenuTotal > 0 ? (
          <p className="mt-4 text-xs leading-relaxed text-faint">
            Not shown: {formatPeso(offMenuTotal)} from {offMenu.map((r) => r.category_name.toLowerCase()).join(" and ")}, which are not
            menu items. The table view lists them.
          </p>
        ) : null}
        {rows.length > 0 ? (
          <p className="mt-2 text-xs leading-relaxed text-faint">
            Amounts are line totals before any discount applied to a whole transaction.
          </p>
        ) : null}
      </CardBody>
    </Card>
  );
}
