import { CalendarDays, Check, ChevronDown } from "lucide-react";
import * as React from "react";
import { useSearchParams } from "react-router";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/menus";
import {
  type DateRange,
  formatDateRange,
  isISODate,
  type RangePreset,
  rangePresets,
  resolvePreset,
  todayInManila,
} from "@/lib/dates";
import { cn } from "@/lib/utils";

export interface RangeSelection {
  preset: RangePreset;
  range: DateRange;
}

type PresetValue = Exclude<RangePreset, "custom">;

/**
 * Keeps a date range in the page URL (?range=last30 or ?from=…&to=…), so a
 * filtered view survives a refresh, the back button and being shared as a link.
 */
export function useDateRangeParam(defaultPreset: PresetValue = "last30"): [RangeSelection, (next: RangeSelection) => void] {
  const [params, setParams] = useSearchParams();
  const today = todayInManila();
  const rangeParam = params.get("range");
  const from = params.get("from");
  const to = params.get("to");

  const selection = React.useMemo<RangeSelection>(() => {
    if (isISODate(from) && isISODate(to) && from <= to) {
      return { preset: "custom", range: { from, to } };
    }
    const preset = rangePresets.some((p) => p.value === rangeParam) ? (rangeParam as PresetValue) : defaultPreset;
    return { preset, range: resolvePreset(preset, today) };
  }, [rangeParam, from, to, defaultPreset, today]);

  const setSelection = React.useCallback(
    (next: RangeSelection) => {
      setParams(
        (prev) => {
          const updated = new URLSearchParams(prev);
          updated.delete("range");
          updated.delete("from");
          updated.delete("to");
          updated.delete("page");
          if (next.preset === "custom") {
            updated.set("from", next.range.from);
            updated.set("to", next.range.to);
          } else if (next.preset !== defaultPreset) {
            updated.set("range", next.preset);
          }
          return updated;
        },
        { replace: true },
      );
    },
    [setParams, defaultPreset],
  );

  return [selection, setSelection];
}

export function rangeSelectionLabel(selection: RangeSelection): string {
  if (selection.preset === "custom") return formatDateRange(selection.range.from, selection.range.to);
  return rangePresets.find((p) => p.value === selection.preset)?.label ?? "Custom range";
}

interface DateRangeFilterProps {
  value: RangeSelection;
  onChange: (next: RangeSelection) => void;
  /** Restrict the presets offered, in display order. */
  presets?: PresetValue[];
  className?: string;
  align?: "start" | "end";
}

/** Preset periods as a list, with a custom range underneath. Scopes everything below it on the page. */
export function DateRangeFilter({ value, onChange, presets, className, align = "start" }: DateRangeFilterProps) {
  const [open, setOpen] = React.useState(false);
  const [from, setFrom] = React.useState(value.range.from);
  const [to, setTo] = React.useState(value.range.to);
  const today = todayInManila();

  React.useEffect(() => {
    if (open) {
      setFrom(value.range.from);
      setTo(value.range.to);
    }
  }, [open, value.range.from, value.range.to]);

  const options = presets ? rangePresets.filter((p) => presets.includes(p.value)) : rangePresets;
  const customValid = isISODate(from) && isISODate(to) && from <= to;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" className={cn("justify-between gap-2.5 font-normal", className)}>
          <CalendarDays className="text-muted" aria-hidden />
          <span className="font-medium">{rangeSelectionLabel(value)}</span>
          {value.preset !== "custom" ? (
            <span className="tnum hidden text-muted sm:inline">{formatDateRange(value.range.from, value.range.to)}</span>
          ) : null}
          <ChevronDown className="text-muted" aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent align={align} className="w-72 p-0">
        <ul className="p-1" role="listbox" aria-label="Period">
          {options.map((preset) => {
            const selected = value.preset === preset.value;
            return (
              <li key={preset.value} role="option" aria-selected={selected}>
                <button
                  type="button"
                  className={cn(
                    "flex w-full items-center justify-between rounded-sm px-2.5 py-2 text-left text-sm transition-colors hover:bg-sand",
                    selected ? "font-medium text-espresso" : "text-charcoal",
                  )}
                  onClick={() => {
                    onChange({ preset: preset.value, range: resolvePreset(preset.value, today) });
                    setOpen(false);
                  }}
                >
                  {preset.label}
                  {selected ? <Check className="size-4 text-gold-deep" strokeWidth={2.5} aria-hidden /> : null}
                </button>
              </li>
            );
          })}
        </ul>
        <form
          className="space-y-2.5 border-t border-line p-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!customValid) return;
            onChange({ preset: "custom", range: { from, to } });
            setOpen(false);
          }}
        >
          <p className="flex items-center justify-between text-[13px] font-medium text-charcoal">
            Custom range
            {value.preset === "custom" ? <Check className="size-4 text-gold-deep" strokeWidth={2.5} aria-hidden /> : null}
          </p>
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1 text-xs text-muted">
              From
              <Input type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} className="h-9 px-2 text-[13px]" />
            </label>
            <label className="space-y-1 text-xs text-muted">
              To
              <Input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} className="h-9 px-2 text-[13px]" />
            </label>
          </div>
          <Button type="submit" size="sm" className="w-full" disabled={!customValid}>
            Apply range
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  );
}
