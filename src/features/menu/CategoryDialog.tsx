import { useMutation } from "@tanstack/react-query";
import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader } from "@/components/ui/dialog";
import { Field, FormError } from "@/components/ui/field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { SwitchRow } from "@/components/ui/menus";
import { productKindLabels, productKinds } from "@/lib/constants";
import { getErrorMessage } from "@/lib/errors";
import type { ProductCategory, ProductKind } from "@/types/domain";
import { categorySchema, createCategory, invalidateMenu, updateCategory } from "./api";
import { fieldErrors } from "./forms";

interface CategoryDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The category to edit, or null to add one. */
  category: ProductCategory | null;
  /** Position for a new category: after the existing ones. */
  nextSortOrder: number;
}

/** Add or edit a section of the menu. */
export function CategoryDialog({ open, onOpenChange, category, nextSortOrder }: CategoryDialogProps) {
  const [name, setName] = React.useState("");
  const [kind, setKind] = React.useState<ProductKind>("food");
  const [description, setDescription] = React.useState("");
  const [isActive, setIsActive] = React.useState(true);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [formError, setFormError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    setName(category?.name ?? "");
    setKind(category?.kind ?? "food");
    setDescription(category?.description ?? "");
    setIsActive(category?.is_active ?? true);
    setErrors({});
    setFormError(null);
  }, [open, category]);

  const save = useMutation({
    mutationFn: async () => {
      const parsed = categorySchema.safeParse({ name, kind, description, is_active: isActive });
      if (!parsed.success) {
        setErrors(fieldErrors(parsed.error));
        return null;
      }
      setErrors({});
      return category ? updateCategory(category.id, parsed.data) : createCategory(parsed.data, nextSortOrder);
    },
    onSuccess: async (saved) => {
      if (!saved) return;
      await invalidateMenu();
      toast.success(category ? `${saved.name} was updated.` : `${saved.name} was added to the menu.`);
      onOpenChange(false);
    },
    onError: (e) => setFormError(getErrorMessage(e)),
  });

  function submit(event: React.FormEvent) {
    event.preventDefault();
    setFormError(null);
    save.mutate();
  }

  return (
    <Dialog open={open} onOpenChange={(next) => (save.isPending ? undefined : onOpenChange(next))}>
      <DialogContent size="sm">
        <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
          <DialogHeader
            title={category ? "Edit category" : "Add a category"}
            description="A section of the menu, such as starters, mains or drinks."
          />
          <DialogBody className="space-y-4">
            <Field label="Name" error={errors.name}>
              {(p) => <Input {...p} value={name} onChange={(e) => setName(e.target.value)} maxLength={120} autoFocus autoComplete="off" />}
            </Field>
            <Field label="Type" hint="Used to group food and drinks in reports.">
              {(p) => (
                <Select {...p} value={kind} onChange={(e) => setKind(e.target.value as ProductKind)}>
                  {productKinds.map((k) => (
                    <option key={k} value={k}>
                      {productKindLabels[k]}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Description" optional error={errors.description} hint="A short line about this section of the menu.">
              {(p) => <Textarea {...p} rows={2} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={300} />}
            </Field>
            <SwitchRow
              label="Show on the website"
              description="When off, this category and every item in it are left out of the public menu."
              checked={isActive}
              onCheckedChange={setIsActive}
            />
            <FormError message={formError} />
          </DialogBody>
          <DialogFooter>
            <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={save.isPending}>
              Cancel
            </Button>
            <Button type="submit" loading={save.isPending}>
              {category ? "Save changes" : "Add category"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
