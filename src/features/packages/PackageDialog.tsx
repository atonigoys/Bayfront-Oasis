import { useMutation } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Plus, X } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader } from "@/components/ui/dialog";
import { Field, FormError } from "@/components/ui/field";
import { Input, MoneyInput, Select, Textarea } from "@/components/ui/input";
import { SwitchRow } from "@/components/ui/menus";
import { fieldErrors } from "@/features/menu/forms";
import { moved } from "@/features/menu/order";
import { priceBasisLabels } from "@/lib/constants";
import { getErrorMessage } from "@/lib/errors";
import type { EventPackage, EventType, PriceBasis } from "@/types/domain";
import { createPackage, invalidatePackages, MAX_INCLUSIONS, packageSchema, toPackageRow, updatePackage } from "./api";

interface PackageDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The package to edit. Null adds a new one. */
  pkg: EventPackage | null;
  /** Values to start a new package from when duplicating. Ignored when `pkg` is set. */
  copyFrom?: EventPackage | null;
  eventTypes: EventType[];
  /** Event type preselected for a new package. */
  defaultEventTypeId?: string | null;
  /** Position for a package added to the end of an event type's list. */
  nextSortOrderFor: (eventTypeId: string) => number;
}

/** Add or edit an event package: what it is, what it costs, who it suits and what it includes. */
export function PackageDialog({ open, onOpenChange, pkg, copyFrom, eventTypes, defaultEventTypeId, nextSortOrderFor }: PackageDialogProps) {
  const [eventTypeId, setEventTypeId] = React.useState("");
  const [name, setName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [pricing, setPricing] = React.useState<"fixed" | "on_request">("fixed");
  const [price, setPrice] = React.useState("");
  const [priceBasis, setPriceBasis] = React.useState<PriceBasis>("per_event");
  const [minGuests, setMinGuests] = React.useState("");
  const [maxGuests, setMaxGuests] = React.useState("");
  const [inclusions, setInclusions] = React.useState<string[]>([]);
  const [isActive, setIsActive] = React.useState(true);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [formError, setFormError] = React.useState<string | null>(null);
  const pricingName = React.useId();

  React.useEffect(() => {
    if (!open) return;
    const source = pkg ?? copyFrom ?? null;
    setEventTypeId(source?.event_type_id ?? defaultEventTypeId ?? eventTypes[0]?.id ?? "");
    setName(pkg ? pkg.name : copyFrom ? `${copyFrom.name} (copy)` : "");
    setDescription(source?.description ?? "");
    setPricing(source && source.price === null ? "on_request" : "fixed");
    setPrice(source && source.price !== null ? Number(source.price).toFixed(2) : "");
    setPriceBasis(source?.price_basis ?? "per_event");
    setMinGuests(source?.min_guests ? String(source.min_guests) : "");
    setMaxGuests(source?.max_guests ? String(source.max_guests) : "");
    setInclusions(source?.inclusions ? [...source.inclusions] : []);
    setIsActive(pkg ? pkg.is_active : copyFrom ? false : true);
    setErrors({});
    setFormError(null);
    // Keyed on ids: a background refetch must not overwrite what is being typed.
  }, [open, pkg?.id, copyFrom?.id]);

  const save = useMutation({
    mutationFn: async () => {
      const parsed = packageSchema.safeParse({
        event_type_id: eventTypeId,
        name,
        description,
        pricing,
        price,
        price_basis: priceBasis,
        min_guests: minGuests,
        max_guests: maxGuests,
        inclusions,
        is_active: isActive,
      });
      if (!parsed.success) {
        setErrors(fieldErrors(parsed.error));
        return null;
      }
      setErrors({});
      const row = toPackageRow(parsed.data);
      if (!pkg) return createPackage(row, nextSortOrderFor(row.event_type_id));
      const movedType = row.event_type_id !== pkg.event_type_id;
      return updatePackage(pkg.id, movedType ? { ...row, sort_order: nextSortOrderFor(row.event_type_id) } : row);
    },
    onSuccess: async (saved) => {
      if (!saved) return;
      await invalidatePackages();
      toast.success(pkg ? `${saved.name} was updated.` : `${saved.name} was added.`);
      onOpenChange(false);
    },
    onError: (e) => setFormError(getErrorMessage(e)),
  });

  function submit(event: React.FormEvent) {
    event.preventDefault();
    setFormError(null);
    save.mutate();
  }

  const inclusionError = Object.entries(errors).find(([key]) => key.startsWith("inclusions"))?.[1];

  return (
    <Dialog open={open} onOpenChange={(next) => (save.isPending ? undefined : onOpenChange(next))}>
      <DialogContent size="md">
        <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
          <DialogHeader
            title={pkg ? "Edit package" : copyFrom ? "Duplicate package" : "Add a package"}
            description={
              copyFrom && !pkg
                ? "A copy to adjust. It starts inactive, so guests do not see it until you switch it on."
                : "Guests see the name, description, price and inclusions exactly as entered here."
            }
          />
          <DialogBody className="space-y-4">
            <Field label="Celebration" error={errors.event_type_id}>
              {(p) => (
                <Select {...p} value={eventTypeId} onChange={(e) => setEventTypeId(e.target.value)}>
                  {eventTypes.map((type) => (
                    <option key={type.id} value={type.id}>
                      {type.name}
                      {type.is_published ? "" : " (hidden from website)"}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Package name" error={errors.name}>
              {(p) => <Input {...p} value={name} onChange={(e) => setName(e.target.value)} maxLength={160} autoFocus autoComplete="off" />}
            </Field>
            <Field label="Description" optional error={errors.description}>
              {(p) => <Textarea {...p} rows={3} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000} />}
            </Field>

            <div className="space-y-3 border-t border-line pt-4" role="group" aria-labelledby={`${pricingName}-label`}>
              <p id={`${pricingName}-label`} className="text-[13px] font-medium text-charcoal">
                Price
              </p>
              <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-charcoal">
                <label className="flex items-center gap-2">
                  <input
                    type="radio"
                    name={pricingName}
                    className="size-4 accent-espresso"
                    checked={pricing === "fixed"}
                    onChange={() => setPricing("fixed")}
                  />
                  Set a price
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="radio"
                    name={pricingName}
                    className="size-4 accent-espresso"
                    checked={pricing === "on_request"}
                    onChange={() => setPricing("on_request")}
                  />
                  Price on request
                </label>
              </div>
              {pricing === "fixed" ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Amount" error={errors.price}>
                    {(p) => <MoneyInput {...p} value={price} onChange={(e) => setPrice(e.target.value)} placeholder="0.00" />}
                  </Field>
                  <Field label="Charged">
                    {(p) => (
                      <Select {...p} value={priceBasis} onChange={(e) => setPriceBasis(e.target.value as PriceBasis)}>
                        <option value="per_event">{priceBasisLabels.per_event}</option>
                        <option value="per_guest">{priceBasisLabels.per_guest}</option>
                      </Select>
                    )}
                  </Field>
                </div>
              ) : (
                <p className="text-[13px] leading-snug text-muted">
                  No amount is stored. Guests see "Price on request" and the price is agreed when the reservation is quoted.
                </p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3 border-t border-line pt-4">
              <Field label="Minimum guests" optional error={errors.min_guests}>
                {(p) => <Input {...p} value={minGuests} onChange={(e) => setMinGuests(e.target.value)} inputMode="numeric" className="tnum" />}
              </Field>
              <Field label="Maximum guests" optional error={errors.max_guests}>
                {(p) => <Input {...p} value={maxGuests} onChange={(e) => setMaxGuests(e.target.value)} inputMode="numeric" className="tnum" />}
              </Field>
            </div>

            <div className="border-t border-line pt-4">
              <InclusionsEditor value={inclusions} onChange={setInclusions} error={inclusionError} />
            </div>

            <div className="border-t border-line pt-4">
              <SwitchRow
                label="Active"
                description="Active packages can be chosen for reservations and, when the celebration is on the website, are shown to guests."
                checked={isActive}
                onCheckedChange={setIsActive}
              />
            </div>
            <FormError message={formError} />
          </DialogBody>
          <DialogFooter>
            <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={save.isPending}>
              Cancel
            </Button>
            <Button type="submit" loading={save.isPending} disabled={eventTypes.length === 0}>
              {pkg ? "Save changes" : "Add package"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** An ordered list of what a package includes: add, edit, remove and reorder lines. */
function InclusionsEditor({
  value,
  onChange,
  error,
}: {
  value: string[];
  onChange: (next: string[]) => void;
  error?: string;
}) {
  const inputs = React.useRef<(HTMLInputElement | null)[]>([]);
  const [focusIndex, setFocusIndex] = React.useState<number | null>(null);
  const headingId = React.useId();

  React.useEffect(() => {
    if (focusIndex === null) return;
    inputs.current[focusIndex]?.focus();
    setFocusIndex(null);
  }, [focusIndex, value.length]);

  const full = value.length >= MAX_INCLUSIONS;

  function insertAfter(index: number) {
    if (full) return;
    const next = value.slice();
    next.splice(index + 1, 0, "");
    onChange(next);
    setFocusIndex(index + 1);
  }

  function remove(index: number) {
    onChange(value.filter((_, i) => i !== index));
    if (value.length > 1) setFocusIndex(Math.max(0, index - 1));
  }

  function move(index: number, direction: -1 | 1) {
    const next = moved(value, index, direction);
    if (!next) return;
    onChange(next);
    setFocusIndex(index + direction);
  }

  return (
    <div className="space-y-2" role="group" aria-labelledby={headingId}>
      <div>
        <p id={headingId} className="text-[13px] font-medium text-charcoal">
          Inclusions<span className="ml-1.5 font-normal text-faint">optional</span>
        </p>
        <p className="mt-0.5 text-[13px] leading-snug text-muted">
          One line for each thing the package includes, in the order guests should read them.
        </p>
      </div>
      {value.length > 0 ? (
        <ol className="space-y-1.5">
          {value.map((line, index) => (
            <li key={index} className="flex items-center gap-1">
              <span className="tnum w-5 shrink-0 text-right text-xs text-faint" aria-hidden>
                {index + 1}
              </span>
              <Input
                ref={(el) => {
                  inputs.current[index] = el;
                }}
                value={line}
                onChange={(e) => onChange(value.map((v, i) => (i === index ? e.target.value : v)))}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    insertAfter(index);
                  }
                }}
                maxLength={200}
                aria-label={`Inclusion ${index + 1}`}
                className="ml-1 h-9"
                autoComplete="off"
              />
              <Button variant="ghost" size="icon-sm" onClick={() => move(index, -1)} disabled={index === 0} aria-label={`Move inclusion ${index + 1} up`}>
                <ArrowUp aria-hidden />
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => move(index, 1)}
                disabled={index === value.length - 1}
                aria-label={`Move inclusion ${index + 1} down`}
              >
                <ArrowDown aria-hidden />
              </Button>
              <Button variant="ghost" size="icon-sm" onClick={() => remove(index)} aria-label={`Remove inclusion ${index + 1}`}>
                <X aria-hidden />
              </Button>
            </li>
          ))}
        </ol>
      ) : null}
      {error ? (
        <p role="alert" className="text-[13px] leading-snug text-danger">
          {error}
        </p>
      ) : null}
      <Button variant="outline" size="sm" onClick={() => insertAfter(value.length - 1)} disabled={full}>
        <Plus aria-hidden />
        Add inclusion
      </Button>
      {full ? <p className="text-[13px] text-muted">A package can list at most {MAX_INCLUSIONS} inclusions.</p> : null}
    </div>
  );
}
