import { useMutation } from "@tanstack/react-query";
import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader } from "@/components/ui/dialog";
import { Field, FormError } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { getErrorMessage } from "@/lib/errors";
import { invalidateFinancials } from "@/lib/query";
import type { Customer } from "@/types/domain";
import { createCustomer, type CustomerInput, customerSchema, updateCustomer } from "./api";

type EditableCustomer = Pick<Customer, "id" | "full_name" | "phone" | "email" | "address" | "notes">;

interface CustomerFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Edit this profile. Leave out to add a new customer. */
  customer?: EditableCustomer | null;
  onSaved?: (customer: Customer) => void;
}

type FieldName = "full_name" | "phone" | "email" | "address" | "notes";

const blank = { full_name: "", phone: "", email: "", address: "", notes: "" };

/** Add a customer, or edit a customer's profile and notes. */
export function CustomerFormDialog({ open, onOpenChange, customer = null, onSaved }: CustomerFormDialogProps) {
  const [values, setValues] = React.useState<Record<FieldName, string>>(blank);
  const [errors, setErrors] = React.useState<Partial<Record<FieldName, string>>>({});
  const [formError, setFormError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    setErrors({});
    setFormError(null);
    setValues(
      customer
        ? {
            full_name: customer.full_name,
            phone: customer.phone ?? "",
            email: customer.email ?? "",
            address: customer.address ?? "",
            notes: customer.notes ?? "",
          }
        : blank,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, customer?.id]);

  const save = useMutation({
    mutationFn: (input: CustomerInput) => (customer ? updateCustomer(customer.id, input) : createCustomer(input)),
    onSuccess: async (saved) => {
      await invalidateFinancials();
      toast.success(customer ? `${saved.full_name}'s profile was updated.` : `${saved.full_name} was added to your customers.`);
      onOpenChange(false);
      onSaved?.(saved);
    },
    onError: (e) => setFormError(getErrorMessage(e)),
  });

  function set(field: FieldName, value: string) {
    setValues((current) => ({ ...current, [field]: value }));
    if (errors[field]) setErrors((current) => ({ ...current, [field]: undefined }));
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const parsed = customerSchema.safeParse(values);
    if (!parsed.success) {
      const found: Partial<Record<FieldName, string>> = {};
      for (const issue of parsed.error.issues) {
        const field = issue.path[0] as FieldName | undefined;
        if (field && !found[field]) found[field] = issue.message;
      }
      setErrors(found);
      setFormError(null);
      return;
    }
    setErrors({});
    setFormError(null);
    save.mutate(parsed.data);
  }

  return (
    <Dialog open={open} onOpenChange={(next) => (save.isPending ? undefined : onOpenChange(next))}>
      <DialogContent size="md">
        <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
          <DialogHeader
            title={customer ? "Edit customer" : "New customer"}
            description={
              customer
                ? "Changes apply to the profile. Contact details already saved on past reservations stay as they were."
                : "Add someone to your customer records. A contact number or email helps match them to future bookings."
            }
          />
          <DialogBody className="space-y-4">
            <Field label="Full name" error={errors.full_name}>
              {(p) => (
                <Input {...p} value={values.full_name} onChange={(e) => set("full_name", e.target.value)} maxLength={160} autoComplete="off" autoFocus />
              )}
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Contact number" optional error={errors.phone}>
                {(p) => (
                  <Input {...p} value={values.phone} onChange={(e) => set("phone", e.target.value)} inputMode="tel" maxLength={40} autoComplete="off" />
                )}
              </Field>
              <Field label="Email" optional error={errors.email}>
                {(p) => (
                  <Input {...p} type="email" value={values.email} onChange={(e) => set("email", e.target.value)} maxLength={254} autoComplete="off" />
                )}
              </Field>
            </div>
            <Field label="Address" optional error={errors.address}>
              {(p) => <Input {...p} value={values.address} onChange={(e) => set("address", e.target.value)} maxLength={300} autoComplete="off" />}
            </Field>
            <Field label="Notes" optional error={errors.notes} hint="Preferences, occasions, anything staff should know. Seen by staff only.">
              {(p) => <Textarea {...p} rows={4} value={values.notes} onChange={(e) => set("notes", e.target.value)} maxLength={2000} />}
            </Field>
            <FormError message={formError} />
          </DialogBody>
          <DialogFooter>
            <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={save.isPending}>
              Cancel
            </Button>
            <Button type="submit" loading={save.isPending}>
              {customer ? "Save changes" : "Add customer"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
