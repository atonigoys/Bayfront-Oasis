import { ChevronRight } from "lucide-react";
import * as React from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { DateRangeFilter, type RangeSelection } from "@/components/admin/DateRangeFilter";
import { FilterBar, PageHeader } from "@/components/admin/PageHeader";
import { Button } from "@/components/ui/button";
import { Card, EmptyState } from "@/components/ui/display";
import { findReport, type ReportDef, reports } from "@/features/reports/catalog";
import { ReportBodyFor } from "@/features/reports/ReportBodies";
import { isISODate, type RangePreset, rangePresets, resolvePreset, todayInManila } from "@/lib/dates";

/**
 * The report's period lives in the URL (?range=… or ?from=…&to=…). With
 * neither, the report opens on its own default period.
 */
function useReportRange(def: ReportDef): [RangeSelection, (next: RangeSelection) => void] {
  const [params, setParams] = useSearchParams();
  const today = todayInManila();
  const rangeParam = params.get("range");
  const from = params.get("from");
  const to = params.get("to");

  const selection = React.useMemo<RangeSelection>(() => {
    if (isISODate(from) && isISODate(to) && from <= to) return { preset: "custom", range: { from, to } };
    const preset = rangePresets.find((p) => p.value === rangeParam)?.value;
    if (preset) return { preset, range: resolvePreset(preset as Exclude<RangePreset, "custom">, today) };
    return def.defaultSelection(today);
  }, [from, to, rangeParam, def, today]);

  const setSelection = React.useCallback(
    (next: RangeSelection) => {
      setParams(
        (prev) => {
          const updated = new URLSearchParams(prev);
          updated.delete("range");
          updated.delete("from");
          updated.delete("to");
          if (next.preset === "custom") {
            updated.set("from", next.range.from);
            updated.set("to", next.range.to);
          } else {
            updated.set("range", next.preset);
          }
          return updated;
        },
        { replace: true },
      );
    },
    [setParams],
  );

  return [selection, setSelection];
}

function ReportIndex() {
  return (
    <>
      <PageHeader
        title="Reports"
        description="Each report is calculated from the recorded transactions, payments and expenses for the period you choose, and can be saved as a PDF or Excel file or printed."
      />
      <Card>
        <ul className="divide-y divide-line">
          {reports.map((report) => (
            <li key={report.id}>
              <Link
                to={`/admin/reports/${report.id}`}
                className="flex items-center gap-4 px-5 py-4 transition-colors hover:bg-ivory"
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-medium text-charcoal">{report.title}</span>
                  <span className="mt-0.5 block text-[13px] leading-snug text-muted">{report.description}</span>
                </span>
                <span className="hidden shrink-0 text-xs text-faint sm:block">{report.defaultLabel}</span>
                <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}

function ReportPage({ def }: { def: ReportDef }) {
  const [selection, setSelection] = useReportRange(def);
  return (
    <>
      <PageHeader title={def.title} description={def.description} back={{ to: "/admin/reports", label: "All reports" }} />
      <FilterBar>
        <DateRangeFilter value={selection} onChange={setSelection} />
      </FilterBar>
      <ReportBodyFor def={def} range={selection.range} />
    </>
  );
}

export default function ReportsPage() {
  const { reportId } = useParams();
  if (!reportId) return <ReportIndex />;
  const def = findReport(reportId);
  if (!def) {
    return (
      <EmptyState
        title="That report does not exist"
        description="It may have been renamed. Choose a report from the list."
        action={
          <Button asChild variant="outline">
            <Link to="/admin/reports">All reports</Link>
          </Button>
        }
      />
    );
  }
  // Keyed so that switching reports starts from that report's own default period and page.
  return <ReportPage key={def.id} def={def} />;
}
