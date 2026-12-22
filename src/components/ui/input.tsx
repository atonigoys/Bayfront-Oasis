import { ChevronDown, Search, X } from "lucide-react";
import * as React from "react";
import { cn } from "@/lib/utils";

export const controlClass =
  "w-full rounded-sm border border-line-strong bg-white px-3 text-sm text-charcoal placeholder:text-faint transition-[border-color,box-shadow] duration-150 focus-visible:border-gold-deep focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/25 disabled:cursor-not-allowed disabled:bg-sand disabled:text-muted aria-[invalid=true]:border-danger aria-[invalid=true]:focus-visible:ring-danger/20";

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, type = "text", ...props }, ref) => (
    <input ref={ref} type={type} className={cn(controlClass, "h-10", className)} {...props} />
  ),
);
Input.displayName = "Input";

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(
  ({ className, rows = 3, ...props }, ref) => (
    <textarea ref={ref} rows={rows} className={cn(controlClass, "min-h-20 py-2 leading-relaxed", className)} {...props} />
  ),
);
Textarea.displayName = "Textarea";

/** A native select, styled. Native keeps it fast and familiar on phones. */
export const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(
  ({ className, children, ...props }, ref) => (
    <span className="relative block">
      <select ref={ref} className={cn(controlClass, "h-10 appearance-none pr-9", className)} {...props}>
        {children}
      </select>
      <ChevronDown
        className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted"
        aria-hidden
      />
    </span>
  ),
);
Select.displayName = "Select";

export const Label = React.forwardRef<HTMLLabelElement, React.LabelHTMLAttributes<HTMLLabelElement>>(
  ({ className, ...props }, ref) => (
    <label ref={ref} className={cn("block text-[13px] font-medium text-charcoal", className)} {...props} />
  ),
);
Label.displayName = "Label";

export const Checkbox = React.forwardRef<HTMLInputElement, Omit<React.InputHTMLAttributes<HTMLInputElement>, "type">>(
  ({ className, ...props }, ref) => (
    <input
      ref={ref}
      type="checkbox"
      className={cn("size-4 shrink-0 rounded-xs border-line-strong accent-espresso", className)}
      {...props}
    />
  ),
);
Checkbox.displayName = "Checkbox";

interface SearchInputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "onChange" | "value"> {
  value: string;
  onValueChange: (value: string) => void;
}

/** Search box with a clear button. Pair with `useDebouncedValue` before querying. */
export function SearchInput({ value, onValueChange, className, placeholder = "Search", ...props }: SearchInputProps) {
  return (
    <span className={cn("relative block", className)}>
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint" aria-hidden />
      <input
        type="search"
        value={value}
        onChange={(e) => onValueChange(e.target.value)}
        placeholder={placeholder}
        className={cn(controlClass, "h-10 pl-9 pr-9 [&::-webkit-search-cancel-button]:hidden")}
        {...props}
      />
      {value ? (
        <button
          type="button"
          onClick={() => onValueChange("")}
          className="absolute right-1.5 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-sm text-muted hover:bg-sand hover:text-charcoal"
          aria-label="Clear search"
        >
          <X className="size-4" aria-hidden />
        </button>
      ) : null}
    </span>
  );
}

interface MoneyInputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "type"> {}

/** Peso amount field. Keeps the raw text so people can type freely; parse with `parseAmount`. */
export const MoneyInput = React.forwardRef<HTMLInputElement, MoneyInputProps>(({ className, ...props }, ref) => (
  <span className="relative block">
    <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted" aria-hidden>
      ₱
    </span>
    <input
      ref={ref}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      className={cn(controlClass, "tnum h-10 pl-7 text-right", className)}
      {...props}
    />
  </span>
));
MoneyInput.displayName = "MoneyInput";
