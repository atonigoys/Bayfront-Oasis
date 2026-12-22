import { useMutation } from "@tanstack/react-query";
import * as React from "react";
import { toast } from "sonner";
import { ImageUpload } from "@/components/admin/ImageUpload";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader } from "@/components/ui/dialog";
import { Field, FormError } from "@/components/ui/field";
import { Input, MoneyInput, Select, Textarea } from "@/components/ui/input";
import { SwitchRow } from "@/components/ui/menus";
import { getErrorMessage } from "@/lib/errors";
import { removeUploadedImage } from "@/lib/images";
import { parseAmount } from "@/lib/money";
import type { Product, ProductCategory } from "@/types/domain";
import { createProduct, invalidateMenu, productSchema, updateProduct } from "./api";
import { fieldErrors } from "./forms";

interface ItemDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The item to edit, or null to add one. */
  product: Product | null;
  categories: ProductCategory[];
  /** Category preselected for a new item. */
  defaultCategoryId?: string | null;
  /** Position for an item added to the end of a category. */
  nextSortOrderFor: (categoryId: string) => number;
}

/** Add or edit a dish or drink: name, description, price, photo and where it shows. */
export function ItemDialog({ open, onOpenChange, product, categories, defaultCategoryId, nextSortOrderFor }: ItemDialogProps) {
  const [categoryId, setCategoryId] = React.useState("");
  const [name, setName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [price, setPrice] = React.useState("");
  const [imageUrl, setImageUrl] = React.useState<string | null>(null);
  const [isAvailable, setIsAvailable] = React.useState(true);
  const [isPublished, setIsPublished] = React.useState(true);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [formError, setFormError] = React.useState<string | null>(null);
  // True once a new item has been saved, so its uploaded photo is kept when the dialog closes.
  const keepUpload = React.useRef(false);

  React.useEffect(() => {
    if (!open) return;
    keepUpload.current = false;
    setCategoryId(product?.category_id ?? defaultCategoryId ?? categories[0]?.id ?? "");
    setName(product?.name ?? "");
    setDescription(product?.description ?? "");
    setPrice(product ? Number(product.price).toFixed(2) : "");
    setImageUrl(product?.image_url ?? null);
    setIsAvailable(product?.is_available ?? true);
    setIsPublished(product?.is_published ?? true);
    setErrors({});
    setFormError(null);
    // Deliberately keyed on the item's id, not the item: the form is filled once per opening,
    // and a background refetch must not overwrite what is being typed.
  }, [open, product?.id]);

  const save = useMutation({
    mutationFn: async () => {
      const parsed = productSchema.safeParse({
        category_id: categoryId,
        name,
        description,
        price,
        is_available: isAvailable,
        is_published: isPublished,
      });
      if (!parsed.success) {
        setErrors(fieldErrors(parsed.error));
        return null;
      }
      setErrors({});
      const row = {
        category_id: parsed.data.category_id,
        name: parsed.data.name,
        description: parsed.data.description,
        price: parseAmount(parsed.data.price) ?? 0,
        image_url: imageUrl,
        is_available: parsed.data.is_available,
        is_published: parsed.data.is_published,
      };
      if (!product) return createProduct(row, nextSortOrderFor(row.category_id));
      const movedCategory = row.category_id !== product.category_id;
      return updateProduct(product.id, movedCategory ? { ...row, sort_order: nextSortOrderFor(row.category_id) } : row);
    },
    onSuccess: async (saved) => {
      if (!saved) return;
      keepUpload.current = true;
      await invalidateMenu();
      toast.success(product ? `${saved.name} was updated.` : `${saved.name} was added to the menu.`);
      onOpenChange(false);
    },
    onError: (e) => setFormError(getErrorMessage(e)),
  });

  // The uploader stores a new photo, and deletes the one it replaces, as soon as a file is
  // chosen. For an item that already exists the change is therefore saved straight away,
  // so the menu never points at a photo that is gone.
  const savePhoto = useMutation({
    mutationFn: (url: string | null) => updateProduct((product as Product).id, { image_url: url }),
    onSuccess: async (_saved, url) => {
      await invalidateMenu();
      toast.success(url ? "Photo saved." : "Photo removed.");
    },
    onError: (e) => toast.error(`The photo could not be saved to this item. ${getErrorMessage(e)}`),
  });

  /** Saves a new or removed photo straight away on an existing record; resolves to whether it was saved. */
  async function handlePhoto(url: string | null): Promise<boolean> {
    const previous = imageUrl;
    setImageUrl(url);
    if (!product) return true;
    try {
      await savePhoto.mutateAsync(url);
      return true;
    } catch {
      setImageUrl(previous); // show what is actually saved
      return false;
    }
  }

  function handleOpenChange(next: boolean) {
    if (save.isPending) return;
    if (!next && !product && imageUrl && !keepUpload.current) {
      // A photo uploaded for an item that was never saved.
      void removeUploadedImage(imageUrl);
    }
    onOpenChange(next);
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    setFormError(null);
    save.mutate();
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent size="md">
        <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
          <DialogHeader title={product ? "Edit menu item" : "Add a menu item"} />
          <DialogBody className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_11rem]">
              <Field label="Name" error={errors.name}>
                {(p) => <Input {...p} value={name} onChange={(e) => setName(e.target.value)} maxLength={160} autoFocus autoComplete="off" />}
              </Field>
              <Field label="Price" error={errors.price}>
                {(p) => <MoneyInput {...p} value={price} onChange={(e) => setPrice(e.target.value)} placeholder="0.00" />}
              </Field>
            </div>
            <Field label="Category" error={errors.category_id}>
              {(p) => (
                <Select {...p} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                  {categories.length === 0 ? <option value="">No categories yet</option> : null}
                  {categories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                      {category.is_active ? "" : " (hidden from website)"}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Description" optional error={errors.description} hint="What a guest should know before ordering.">
              {(p) => <Textarea {...p} rows={3} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={600} />}
            </Field>
            <div className="space-y-1.5">
              <p className="text-[13px] font-medium text-charcoal">
                Photo<span className="ml-1.5 font-normal text-faint">optional</span>
              </p>
              <ImageUpload value={imageUrl} onChange={handlePhoto} folder="menu" aspect="video" maxDimension={1600} disabled={savePhoto.isPending} />
              {product ? <p className="text-[13px] text-muted">A new or removed photo is saved to the item straight away.</p> : null}
            </div>
            <div className="space-y-4 border-t border-line pt-4">
              <SwitchRow
                label="Available today"
                description="Turn off when the kitchen has run out, and back on when it returns."
                checked={isAvailable}
                onCheckedChange={setIsAvailable}
              />
              <SwitchRow
                label="Show on website"
                description="Turn off to leave the item off the public menu. It stays in this list for staff."
                checked={isPublished}
                onCheckedChange={setIsPublished}
              />
            </div>
            <FormError message={formError} />
          </DialogBody>
          <DialogFooter>
            <Button variant="ghost" onClick={() => handleOpenChange(false)} disabled={save.isPending}>
              Cancel
            </Button>
            <Button type="submit" loading={save.isPending} disabled={categories.length === 0}>
              {product ? "Save changes" : "Add item"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
