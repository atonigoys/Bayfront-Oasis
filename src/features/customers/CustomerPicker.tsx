import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronsUpDown, Plus, UserRound, X } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { SampleBadge, Spinner } from "@/components/ui/display";
import { FormError } from "@/components/ui/field";
import { controlClass, Input, Label, SearchInput } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/menus";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { getErrorMessage } from "@/lib/errors";
import { qk } from "@/lib/query";
import { cn } from "@/lib/utils";
import { createCustomer, type CustomerLite, customerSchema, searchCustomers } from "./api";

interface CustomerPickerProps {
  value: CustomerLite | null;
  onChange: (customer: CustomerLite | null) => void;
  /** Text shown when nothing is selected. */
  placeholder?: string;
  /** Offer a "no customer record" choice (walk-in sales). The label names it. */
  noneLabel?: string;
  disabled?: boolean;
  id?: string;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
}

/**
 * Find an existing customer by name, phone or email, or add a new one without
 * leaving the form. Used wherever a record is assigned to a customer.
 */
export function CustomerPicker({
  value,
  onChange,
  placeholder = "Search or add a customer",
  noneLabel,
  disabled,
  ...aria
}: CustomerPickerProps) {
  const [open, setOpen] = React.useState(false);
  const [mode, setMode] = React.useState<"search" | "create">("search");
  const [term, setTerm] = React.useState("");
  const debounced = useDebouncedValue(term, 250);

  React.useEffect(() => {
    if (open) {
      setMode("search");
      setTerm("");
    }
  }, [open]);

  const results = useQuery({
    queryKey: [...qk.customers, "search", debounced],
    queryFn: () => searchCustomers(debounced),
    enabled: open && mode === "search",
    staleTime: 15_000,
  });

  function choose(customer: CustomerLite | null) {
    onChange(customer);
    setOpen(false);
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <div className="relative">
        <PopoverTrigger asChild>
          <button
            type="button"
            disabled={disabled}
            className={cn(controlClass, "flex h-10 items-center gap-2 pr-9 text-left")}
            {...aria}
          >
            <UserRound className="size-4 shrink-0 text-faint" aria-hidden />
            {value ? (
              <span className="min-w-0 flex-1 truncate">
                <span className="font-medium">{value.full_name}</span>
                {value.phone ? <span className="ml-2 text-muted">{value.phone}</span> : null}
              </span>
            ) : (
              <span className="flex-1 truncate text-faint">{noneLabel ?? placeholder}</span>
            )}
          </button>
        </PopoverTrigger>
        {value && !disabled ? (
          <button
            type="button"
            onClick={() => onChange(null)}
            className="absolute right-1.5 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-sm text-muted hover:bg-sand hover:text-charcoal"
            aria-label={`Clear ${value.full_name}`}
          >
            <X className="size-4" aria-hidden />
          </button>
        ) : (
          <ChevronsUpDown
            className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted"
            aria-hidden
          />
        )}
      </div>

      <PopoverContent className="w-[min(24rem,calc(100vw-2rem))] p-0">
        {mode === "search" ? (
          <div>
            <div className="p-2">
              <SearchInput value={term} onValueChange={setTerm} placeholder="Name, phone or email" autoFocus />
            </div>
            <div className="scrollbar-quiet max-h-64 overflow-y-auto border-t border-line p-1">
              {noneLabel ? (
                <button
                  type="button"
                  onClick={() => choose(null)}
                  className="block w-full rounded-sm px-2.5 py-2 text-left text-sm text-muted hover:bg-sand"
                >
                  {noneLabel}
                </button>
              ) : null}
              {results.isPending ? (
                <div className="flex items-center gap-2 px-2.5 py-3 text-[13px] text-muted">
                  <Spinner className="size-4" label="Searching" /> Searching…
                </div>
              ) : results.isError ? (
                <p className="px-2.5 py-3 text-[13px] text-danger">{getErrorMessage(results.error)}</p>
              ) : results.data.length === 0 ? (
                <p className="px-2.5 py-3 text-[13px] text-muted">
                  {debounced ? `No customer matches "${debounced}".` : "No customers yet."}
                </p>
              ) : (
                results.data.map((customer) => (
                  <button
                    key={customer.id}
                    type="button"
                    onClick={() => choose(customer)}
                    className={cn(
                      "flex w-full items-center justify-between gap-3 rounded-sm px-2.5 py-2 text-left hover:bg-sand",
                      value?.id === customer.id && "bg-sand",
                    )}
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium text-charcoal">{customer.full_name}</span>
                      <span className="block truncate text-xs text-muted">
                        {[customer.phone, customer.email].filter(Boolean).join(" · ") || "No contact details"}
                      </span>
                    </span>
                    {customer.is_sample ? <SampleBadge /> : null}
                  </button>
                ))
              )}
            </div>
            <div className="border-t border-line p-1">
              <button
                type="button"
                onClick={() => setMode("create")}
                className="flex w-full items-center gap-2 rounded-sm px-2.5 py-2 text-left text-sm font-medium text-gold-deep hover:bg-gold-wash"
              >
                <Plus className="size-4" aria-hidden />
                Add a new customer{term.trim() ? `: "${term.trim()}"` : ""}
              </button>
            </div>
          </div>
        ) : (
          <NewCustomerForm initialName={term.trim()} onCancel={() => setMode("search")} onCreated={choose} />
        )}
      </PopoverContent>
    </Popover>
  );
}

function NewCustomerForm({
  initialName,
  onCancel,
  onCreated,
}: {
  initialName: string;
  onCancel: () => void;
  onCreated: (customer: CustomerLite) => void;
}) {
  const queryClient = useQueryClient();
  const looksLikePhone = /^[\d\s+()-]{7,}$/.test(initialName);
  const [fullName, setFullName] = React.useState(looksLikePhone ? "" : initialName);
  const [phone, setPhone] = React.useState(looksLikePhone ? initialName : "");
  const [email, setEmail] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);

  const create = useMutation({
    mutationFn: createCustomer,
    onSuccess: async (customer) => {
      await queryClient.invalidateQueries({ queryKey: qk.customers });
      toast.success(`${customer.full_name} was added to your customers.`);
      onCreated(customer);
    },
    onError: (e) => setError(getErrorMessage(e)),
  });

  function submit(event: React.FormEvent) {
    event.preventDefault();
    event.stopPropagation();
    const parsed = customerSchema.safeParse({ full_name: fullName, phone, email });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check the details and try again.");
      return;
    }
    setError(null);
    create.mutate(parsed.data);
  }

  return (
    <form onSubmit={submit} className="space-y-3 p-3" noValidate>
      <p className="text-sm font-semibold text-charcoal">New customer</p>
      <div className="space-y-1.5">
        <Label htmlFor="new-customer-name">Full name</Label>
        <Input id="new-customer-name" value={fullName} onChange={(e) => setFullName(e.target.value)} autoFocus autoComplete="off" />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-1.5">
          <Label htmlFor="new-customer-phone">Contact number</Label>
          <Input id="new-customer-phone" value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" autoComplete="off" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="new-customer-email">Email</Label>
          <Input id="new-customer-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" />
        </div>
      </div>
      <FormError message={error} />
      <div className="flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={onCancel} disabled={create.isPending}>
          Back to search
        </Button>
        <Button type="submit" size="sm" loading={create.isPending}>
          Add customer
        </Button>
      </div>
    </form>
  );
}
