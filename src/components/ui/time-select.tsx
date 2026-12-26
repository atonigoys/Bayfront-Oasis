import { Check, ChevronDown, ChevronUp, Clock } from "lucide-react";
import { Select as SelectPrimitive } from "radix-ui";
import * as React from "react";
import { formatTime, timeChoices } from "@/lib/dates";
import { cn, makeRoomBelow } from "@/lib/utils";
import type { FieldControlProps } from "./field";
import { controlClass } from "./input";

/** Radix reserves "" for "nothing chosen", so clearing the time needs its own value. */
const NONE = "none";
/** Where the list opens when nothing is chosen yet, so nobody scrolls past the small hours. */
const OPENS_AT = "10:00";
const LIST_HEIGHT = 320;

interface TimeSelectProps extends Partial<FieldControlProps> {
  /** HH:MM, or "" for none. */
  value: string;
  onValueChange: (value: string) => void;
  /** Offer only times later than this (HH:MM). */
  after?: string;
  placeholder?: string;
  /** Adds a first choice with this text that clears the time. */
  clearLabel?: string;
  className?: string;
}

const itemClass =
  "relative flex h-10 cursor-pointer select-none items-center rounded-sm pl-3 pr-9 text-[15px] tabular-nums text-charcoal outline-none data-[highlighted]:bg-sand data-[state=checked]:bg-espresso data-[state=checked]:font-medium data-[state=checked]:text-ivory";

function Item({ value, children }: { value: string; children: React.ReactNode }) {
  return (
    <SelectPrimitive.Item value={value} data-time={value} className={itemClass}>
      <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
      <SelectPrimitive.ItemIndicator className="absolute right-3">
        <Check className="size-4" aria-hidden />
      </SelectPrimitive.ItemIndicator>
    </SelectPrimitive.Item>
  );
}

/** A time of day in half-hour steps. The list always opens below the field. */
export function TimeSelect({
  value,
  onValueChange,
  after,
  placeholder = "Choose a time",
  clearLabel,
  className,
  ...props
}: TimeSelectProps) {
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const startLater = React.useRef(false);

  function onOpenChange(open: boolean) {
    if (!open) return;
    makeRoomBelow(triggerRef.current, LIST_HEIGHT);
    startLater.current = !value;
  }

  // Radix focuses the first item once the list is in place. With nothing chosen, move on to OPENS_AT.
  function onFirstFocus(event: React.FocusEvent<HTMLDivElement>) {
    if (!startLater.current) return;
    startLater.current = false;
    const item = event.currentTarget.querySelector<HTMLElement>(`[data-time="${OPENS_AT}"]`);
    item?.focus({ preventScroll: true });
    item?.scrollIntoView({ block: "start", behavior: "instant" });
  }

  return (
    <SelectPrimitive.Root
      value={value}
      // The hidden form control can report "" while its options load; that is not a choice.
      onValueChange={(next) => next && onValueChange(next === NONE ? "" : next)}
      onOpenChange={onOpenChange}
    >
      <SelectPrimitive.Trigger
        ref={triggerRef}
        className={cn(
          controlClass,
          "group flex h-10 scroll-mt-28 items-center justify-between gap-2 text-left tabular-nums data-[placeholder]:text-muted data-[state=open]:border-gold-deep",
          className,
        )}
        {...props}
      >
        <span className="truncate">
          <SelectPrimitive.Value placeholder={placeholder} />
        </span>
        <Clock className="size-4 shrink-0 text-muted" aria-hidden />
      </SelectPrimitive.Trigger>
      <SelectPrimitive.Portal>
        <SelectPrimitive.Content
          position="popper"
          side="bottom"
          sideOffset={6}
          avoidCollisions={false}
          className="z-[60] flex max-h-[min(20rem,calc(var(--radix-select-content-available-height)-0.75rem))] w-[var(--radix-select-trigger-width)] min-w-40 flex-col overflow-hidden rounded-md border border-line bg-white shadow-raised data-[state=open]:animate-fade-in"
        >
          <SelectPrimitive.ScrollUpButton className="grid h-7 shrink-0 place-items-center border-b border-line text-muted">
            <ChevronUp className="size-4" aria-hidden />
          </SelectPrimitive.ScrollUpButton>
          <SelectPrimitive.Viewport onFocusCapture={onFirstFocus} className="min-h-0 p-1.5">
            {clearLabel ? <Item value={NONE}>{clearLabel}</Item> : null}
            {timeChoices(value, after).map((time) => (
              <Item key={time} value={time}>
                {formatTime(time)}
              </Item>
            ))}
            {!value && timeChoices(value, after).length === 0 ? (
              <p className="px-3 py-4 text-sm text-muted">No times left today. Choose another date.</p>
            ) : null}
          </SelectPrimitive.Viewport>
          <SelectPrimitive.ScrollDownButton className="grid h-7 shrink-0 place-items-center border-t border-line text-muted">
            <ChevronDown className="size-4" aria-hidden />
          </SelectPrimitive.ScrollDownButton>
        </SelectPrimitive.Content>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  );
}
