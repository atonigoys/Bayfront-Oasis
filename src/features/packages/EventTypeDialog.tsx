import { useMutation } from "@tanstack/react-query";
import * as React from "react";
import { toast } from "sonner";
import { ImageUpload } from "@/components/admin/ImageUpload";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader } from "@/components/ui/dialog";
import { Field, FormError } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { SwitchRow } from "@/components/ui/menus";
import { fieldErrors, parseOptionalCount } from "@/features/menu/forms";
import { eventStockImages } from "@/lib/constants";
import { getErrorMessage } from "@/lib/errors";
import { removeUploadedImage } from "@/lib/images";
import { slugify } from "@/lib/utils";
import type { EventType } from "@/types/domain";
import { createEventType, eventTypeSchema, invalidatePackages, updateEventType } from "./api";

interface EventTypeDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The event type to edit, or null to add one. */
  eventType: EventType | null;
  nextSortOrder: number;
}

/** Add or edit a kind of celebration: its name, copy, photo, guest capacity and whether the website lists it. */
export function EventTypeDialog({ open, onOpenChange, eventType, nextSortOrder }: EventTypeDialogProps) {
  const [name, setName] = React.useState("");
  const [slug, setSlug] = React.useState("");
  const [slugEdited, setSlugEdited] = React.useState(false);
  const [summary, setSummary] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [imageUrl, setImageUrl] = React.useState<string | null>(null);
  const [minGuests, setMinGuests] = React.useState("");
  const [maxGuests, setMaxGuests] = React.useState("");
  const [isPublished, setIsPublished] = React.useState(true);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [formError, setFormError] = React.useState<string | null>(null);
  const keepUpload = React.useRef(false);

  React.useEffect(() => {
    if (!open) return;
    keepUpload.current = false;
    setName(eventType?.name ?? "");
    setSlug(eventType?.slug ?? "");
    setSlugEdited(false);
    setSummary(eventType?.summary ?? "");
    setDescription(eventType?.description ?? "");
    setImageUrl(eventType?.image_url ?? null);
    setMinGuests(eventType?.min_guests ? String(eventType.min_guests) : "");
    setMaxGuests(eventType?.max_guests ? String(eventType.max_guests) : "");
    setIsPublished(eventType?.is_published ?? true);
    setErrors({});
    setFormError(null);
    // Keyed on the id, not the record: a background refetch must not overwrite what is being typed.
  }, [open, eventType?.id]);

  const effectiveSlug = eventType ? eventType.slug : slug;

  const save = useMutation({
    mutationFn: async () => {
      const parsed = eventTypeSchema.safeParse({
        name,
        slug: effectiveSlug,
        summary,
        description,
        min_guests: minGuests,
        max_guests: maxGuests,
        is_published: isPublished,
      });
      if (!parsed.success) {
        setErrors(fieldErrors(parsed.error));
        return null;
      }
      setErrors({});
      const row = {
        name: parsed.data.name,
        slug: parsed.data.slug,
        summary: parsed.data.summary,
        description: parsed.data.description,
        image_url: imageUrl,
        min_guests: parseOptionalCount(parsed.data.min_guests) ?? null,
        max_guests: parseOptionalCount(parsed.data.max_guests) ?? null,
        is_published: parsed.data.is_published,
      };
      return eventType ? updateEventType(eventType.id, row) : createEventType(row, nextSortOrder);
    },
    onSuccess: async (saved) => {
      if (!saved) return;
      keepUpload.current = true;
      await invalidatePackages();
      toast.success(eventType ? `${saved.name} was updated.` : `${saved.name} was added.`);
      onOpenChange(false);
    },
    onError: (e) => setFormError(getErrorMessage(e)),
  });

  // The uploader stores a new photo, and deletes the one it replaces, as soon as a file is
  // chosen, so for an existing event type the change is saved straight away.
  const savePhoto = useMutation({
    mutationFn: (url: string | null) => updateEventType((eventType as EventType).id, { image_url: url }),
    onSuccess: async (_saved, url) => {
      await invalidatePackages();
      toast.success(url ? "Photo saved." : "Photo removed.");
    },
    onError: (e) => toast.error(`The photo could not be saved. ${getErrorMessage(e)}`),
  });

  /** Saves a new or removed photo straight away on an existing record; resolves to whether it was saved. */
  async function handlePhoto(url: string | null): Promise<boolean> {
    const previous = imageUrl;
    setImageUrl(url);
    if (!eventType) return true;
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
    if (!next && !eventType && imageUrl && !keepUpload.current) void removeUploadedImage(imageUrl);
    onOpenChange(next);
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    setFormError(null);
    save.mutate();
  }

  const placeholder = eventStockImages[effectiveSlug];

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent size="md">
        <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
          <DialogHeader
            title={eventType ? `Edit ${eventType.name}` : "Add an event type"}
            description="A kind of celebration the venue hosts. Each one has its own page on the website."
          />
          <DialogBody className="space-y-4">
            <Field label="Name" error={errors.name}>
              {(p) => (
                <Input
                  {...p}
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (!eventType && !slugEdited) setSlug(slugify(e.target.value));
                  }}
                  maxLength={120}
                  autoFocus
                  autoComplete="off"
                />
              )}
            </Field>
            <Field
              label="Web address"
              error={errors.slug}
              hint={
                eventType
                  ? "Fixed once created, so links to this page keep working."
                  : `The page will be at /events/${slug || "…"}. It cannot be changed later.`
              }
            >
              {(p) => (
                <Input
                  {...p}
                  value={effectiveSlug}
                  onChange={(e) => {
                    setSlug(e.target.value.toLowerCase());
                    setSlugEdited(true);
                  }}
                  disabled={Boolean(eventType)}
                  maxLength={80}
                  autoComplete="off"
                  spellCheck={false}
                />
              )}
            </Field>
            <Field label="Summary" optional error={errors.summary} hint="One or two sentences shown where celebrations are listed.">
              {(p) => <Textarea {...p} rows={2} value={summary} onChange={(e) => setSummary(e.target.value)} maxLength={240} />}
            </Field>
            <Field label="Description" optional error={errors.description} hint="The longer text on this celebration's own page.">
              {(p) => <Textarea {...p} rows={5} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={4000} />}
            </Field>
            <div className="space-y-1.5">
              <p className="text-[13px] font-medium text-charcoal">Photo</p>
              <ImageUpload
                value={imageUrl}
                onChange={handlePhoto}
                folder="events"
                placeholderUrl={placeholder}
                aspect="video"
                disabled={savePhoto.isPending}
              />
              <p className="text-[13px] text-muted">
                {placeholder && !imageUrl ? "The website shows a placeholder stock photo until you upload your own. " : ""}
                {eventType ? "A new or removed photo is saved straight away." : ""}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Minimum guests" optional error={errors.min_guests}>
                {(p) => <Input {...p} value={minGuests} onChange={(e) => setMinGuests(e.target.value)} inputMode="numeric" className="tnum" />}
              </Field>
              <Field label="Maximum guests" optional error={errors.max_guests}>
                {(p) => <Input {...p} value={maxGuests} onChange={(e) => setMaxGuests(e.target.value)} inputMode="numeric" className="tnum" />}
              </Field>
            </div>
            <p className="-mt-2 text-[13px] text-muted">
              The number of guests this kind of event can host. Leave both blank if it has not been decided.
            </p>
            <div className="border-t border-line pt-4">
              <SwitchRow
                label="Show on the website"
                description="When off, this celebration and its packages are hidden from visitors."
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
            <Button type="submit" loading={save.isPending}>
              {eventType ? "Save changes" : "Add event type"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
