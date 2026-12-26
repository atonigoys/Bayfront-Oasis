import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { Popover } from "radix-ui";
import * as React from "react";
import {
  addDays,
  addMonths,
  endOfMonth,
  formatDate,
  isISODate,
  type ISODate,
  parseISODate,
  startOfMonth,
  todayInManila,
} from "@/lib/dates";
import { cn, makeRoomBelow } from "@/lib/utils";
import type { FieldControlProps } from "./field";
import { controlClass } from "./input";

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const CALENDAR_HEIGHT = 410;

interface DatePickerProps extends Partial<FieldControlProps> {
  /** YYYY-MM-DD, or "" for none. */
  value: string;
  onValueChange: (value: ISODate) => void;
  min?: ISODate;
  max?: ISODate;
  placeholder?: string;
  className?: string;
}

/** The weeks (Sunday first) that cover a month. */
function weeksOf(month: ISODate): ISODate[][] {
  const first = addDays(month, -parseISODate(month).getUTCDay());
  const last = endOfMonth(month);
  const weeks: ISODate[][] = [];
  for (let day = first; day <= last; day = addDays(day, 7)) {
    weeks.push(Array.from({ length: 7 }, (_, i) => addDays(day, i)));
  }
  return weeks;
}

/** A date field with a calendar that opens below it. Arrow keys, Home, End and Page Up/Down move between days. */
export function DatePicker({
  value,
  onValueChange,
  min,
  max,
  placeholder = "Choose a date",
  className,
  "aria-describedby": describedBy,
  ...props
}: DatePickerProps) {
  const [open, setOpen] = React.useState(false);
  const [active, setActive] = React.useState<ISODate>(todayInManila());
  // Inside a dialog the calendar belongs to it, so scrolling and focus keep working there.
  const [container, setContainer] = React.useState<HTMLElement | null>(null);
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const gridRef = React.useRef<HTMLTableElement>(null);
  const valueId = React.useId();
  const headingId = React.useId();

  const today = todayInManila();
  const selected = isISODate(value) ? value : "";
  const month = startOfMonth(active);
  const allowed = (day: ISODate) => (!min || day >= min) && (!max || day <= max);
  const clamp = (day: ISODate) => (min && day < min ? min : max && day > max ? max : day);
  const canGoBack = !min || month > min;
  const canGoForward = !max || endOfMonth(month) < max;

  function onOpenChange(next: boolean) {
    if (next) {
      setActive(clamp(selected || today));
      setContainer(triggerRef.current?.closest<HTMLElement>('[role="dialog"]') ?? null);
      makeRoomBelow(triggerRef.current, CALENDAR_HEIGHT);
    }
    setOpen(next);
  }

  function focusDay(day: ISODate) {
    const target = clamp(day);
    setActive(target);
    requestAnimationFrame(() => gridRef.current?.querySelector<HTMLElement>(`[data-day="${target}"]`)?.focus());
  }

  function choose(day: ISODate) {
    onValueChange(day);
    setOpen(false);
  }

  function onKeyDown(event: React.KeyboardEvent) {
    const weekday = parseISODate(active).getUTCDay();
    const moves: Record<string, () => ISODate> = {
      ArrowLeft: () => addDays(active, -1),
      ArrowRight: () => addDays(active, 1),
      ArrowUp: () => addDays(active, -7),
      ArrowDown: () => addDays(active, 7),
      Home: () => addDays(active, -weekday),
      End: () => addDays(active, 6 - weekday),
      PageUp: () => addMonths(active, -1),
      PageDown: () => addMonths(active, 1),
    };
    const move = moves[event.key];
    if (!move) return;
    event.preventDefault();
    focusDay(move());
  }

  const navClass =
    "grid size-9 place-items-center rounded-sm text-charcoal transition-colors hover:bg-sand disabled:cursor-not-allowed disabled:text-line-strong disabled:hover:bg-transparent";

  return (
    <Popover.Root open={open} onOpenChange={onOpenChange}>
      <Popover.Trigger
        ref={triggerRef}
        type="button"
        aria-describedby={[valueId, describedBy].filter(Boolean).join(" ")}
        className={cn(
          controlClass,
          "flex h-10 scroll-mt-28 items-center justify-between gap-2 text-left tabular-nums data-[state=open]:border-gold-deep",
          className,
        )}
        {...props}
      >
        <span id={valueId} className={cn("truncate", !selected && "text-muted")}>
          {selected ? `${formatDate(selected, "weekday")}, ${selected.slice(0, 4)}` : placeholder}
        </span>
        <CalendarDays className="size-4 shrink-0 text-muted" aria-hidden />
      </Popover.Trigger>
      <Popover.Portal container={container}>
        <Popover.Content
          side="bottom"
          align="start"
          sideOffset={6}
          avoidCollisions={false}
          aria-labelledby={headingId}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            gridRef.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus({ preventScroll: true });
          }}
          className="z-[60] max-h-[calc(var(--radix-popover-content-available-height)-0.75rem)] w-[min(20rem,calc(100vw-2rem))] overflow-y-auto rounded-md border border-line bg-white p-4 shadow-raised outline-none data-[state=open]:animate-fade-in"
        >
          <div className="flex items-center justify-between">
            <button type="button" className={navClass} disabled={!canGoBack} aria-label="Previous month" onClick={() => setActive(clamp(addMonths(active, -1)))}>
              <ChevronLeft className="size-4" aria-hidden />
            </button>
            <h2 id={headingId} aria-live="polite" className="font-serif text-lg leading-none text-espresso">
              {formatDate(month, "monthYear")}
            </h2>
            <button type="button" className={navClass} disabled={!canGoForward} aria-label="Next month" onClick={() => setActive(clamp(addMonths(active, 1)))}>
              <ChevronRight className="size-4" aria-hidden />
            </button>
          </div>

          <table ref={gridRef} role="grid" aria-labelledby={headingId} onKeyDown={onKeyDown} className="mt-3 w-full table-fixed border-collapse">
            <thead>
              <tr>
                {WEEKDAYS.map((name) => (
                  <th key={name} scope="col" abbr={name} className="h-8 p-0 text-center text-xs font-medium text-muted">
                    {name.slice(0, 2)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {weeksOf(month).map((week) => (
                <tr key={week[0]}>
                  {week.map((day) => {
                    if (day.slice(0, 7) !== month.slice(0, 7)) return <td key={day} className="p-0" />;
                    const isSelected = day === selected;
                    return (
                      <td key={day} role="gridcell" aria-selected={isSelected} className="p-0.5">
                        <button
                          type="button"
                          data-day={day}
                          tabIndex={day === active ? 0 : -1}
                          disabled={!allowed(day)}
                          aria-label={formatDate(day, "full")}
                          aria-current={day === today ? "date" : undefined}
                          onClick={() => choose(day)}
                          className={cn(
                            "grid h-9 w-full place-items-center rounded-sm border border-transparent text-sm tabular-nums text-charcoal transition-colors hover:bg-gold-wash disabled:cursor-not-allowed disabled:text-line-strong disabled:hover:bg-transparent",
                            day === today && "border-gold font-semibold",
                            isSelected && "bg-espresso font-semibold text-ivory hover:bg-walnut",
                          )}
                        >
                          {Number(day.slice(8))}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>

          {allowed(today) ? (
            <div className="mt-3 border-t border-line pt-3">
              <button type="button" onClick={() => choose(today)} className="rounded-sm text-sm font-medium text-gold-deep underline-offset-4 hover:underline">
                Choose today
              </button>
            </div>
          ) : null}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
