import { useMutation } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, Pencil, Trash2, Upload } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader } from "@/components/ui/dialog";
import { Badge, Card, CardBody, EmptyState, ErrorState, LoadingBlock, SampleBadge } from "@/components/ui/display";
import { Field, FormError } from "@/components/ui/field";
import { Select } from "@/components/ui/input";
import { Switch, SwitchRow, Tooltip } from "@/components/ui/menus";
import { useGallery } from "@/features/content/api";
import { GALLERY_LIMIT, galleryCategories, galleryCategoryLabels } from "@/lib/constants";
import { getErrorMessage } from "@/lib/errors";
import { ACCEPTED_IMAGE_TYPES } from "@/lib/images";
import { cn, plural } from "@/lib/utils";
import type { GalleryCategory, GalleryImage } from "@/types/domain";
import {
  addGalleryImages,
  deleteGalleryImage,
  type GalleryImageInput,
  moveBeside,
  reorderGallery,
  updateGalleryImage,
  uploadGalleryFile,
} from "../api";
import { SectionHeading, TextField } from "../forms";

type CategoryFilter = GalleryCategory | "all";

function UploadPanel({ images }: { images: GalleryImage[] }) {
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [category, setCategory] = React.useState<GalleryCategory>("venue");
  const [publish, setPublish] = React.useState(true);
  const [progress, setProgress] = React.useState<{ done: number; total: number } | null>(null);
  const [problems, setProblems] = React.useState<string[]>([]);
  const room = Math.max(0, GALLERY_LIMIT - images.length);

  async function handleFiles(list: FileList | null) {
    const chosen = Array.from(list ?? []);
    if (chosen.length === 0 || progress) return;
    // Only as many as there is room for: the gallery holds GALLERY_LIMIT photographs.
    const files = chosen.slice(0, room);
    const failed: string[] = chosen
      .slice(room)
      .map((file) => `${file.name}: not added, the gallery already holds ${GALLERY_LIMIT} photographs.`);
    setProblems([]);
    if (files.length === 0) {
      setProblems(failed);
      if (inputRef.current) inputRef.current.value = "";
      return;
    }
    setProgress({ done: 0, total: files.length });

    const uploaded: GalleryImageInput[] = [];
    for (const [index, file] of files.entries()) {
      try {
        const result = await uploadGalleryFile(file);
        uploaded.push({
          image_url: result.url,
          caption: "",
          category,
          width: result.width,
          height: result.height,
          is_published: publish,
        });
      } catch (e) {
        failed.push(`${file.name}: ${getErrorMessage(e, "could not be uploaded.")}`);
      }
      setProgress({ done: index + 1, total: files.length });
    }

    try {
      await addGalleryImages(uploaded, images);
      if (uploaded.length > 0) {
        toast.success(
          `${plural(uploaded.length, "photograph")} added to the gallery${publish ? " and published" : " as hidden"}.`,
        );
      }
    } catch (e) {
      failed.push(`The uploaded files could not be added to the gallery: ${getErrorMessage(e)}`);
    } finally {
      setProblems(failed);
      setProgress(null);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <Card>
      <CardBody className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)] sm:items-end">
          <Field label="Category for new photographs">
            {(p) => (
              <Select {...p} value={category} onChange={(e) => setCategory(e.target.value as GalleryCategory)} disabled={Boolean(progress)}>
                {galleryCategories.map((value) => (
                  <option key={value} value={value}>
                    {galleryCategoryLabels[value]}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <SwitchRow
            label="Publish straight away"
            description="Turn off to add photographs hidden, then publish them one by one."
            checked={publish}
            onCheckedChange={setPublish}
            disabled={Boolean(progress)}
          />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <input
            ref={inputRef}
            type="file"
            accept={ACCEPTED_IMAGE_TYPES.join(",")}
            multiple
            className="sr-only"
            tabIndex={-1}
            aria-label="Choose photographs to upload"
            onChange={(e) => void handleFiles(e.target.files)}
          />
          <Button onClick={() => inputRef.current?.click()} loading={Boolean(progress)} disabled={room === 0}>
            {progress ? null : <Upload aria-hidden />}
            {progress ? `Uploading ${Math.min(progress.done + 1, progress.total)} of ${progress.total}…` : "Upload photographs"}
          </Button>
          <p className="text-[13px] text-muted">
            Choose one or several. JPEG, PNG or WebP; each is saved as WebP and large photographs are resized automatically. Upload only
            photographs you have the right to publish.
          </p>
        </div>
        <p className={cn("text-[13px]", room === 0 ? "font-medium text-warning" : "text-muted")}>
          {room === 0
            ? `The gallery is full: it holds ${GALLERY_LIMIT} photographs. Delete some to add new ones.`
            : `${images.length} of ${GALLERY_LIMIT} photographs used. You can add ${plural(room, "more photograph")}.`}
        </p>
        {problems.length > 0 ? (
          <div role="alert" className="rounded-sm border border-danger/25 bg-danger-wash px-3 py-2 text-[13px] text-danger">
            <p className="font-medium">Some files were not added:</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-5">
              {problems.map((problem) => (
                <li key={problem}>{problem}</li>
              ))}
            </ul>
          </div>
        ) : null}
      </CardBody>
    </Card>
  );
}

function EditImageDialog({ image, onClose }: { image: GalleryImage | null; onClose: () => void }) {
  const [caption, setCaption] = React.useState("");
  const [category, setCategory] = React.useState<GalleryCategory>("venue");
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (image) {
      setCaption(image.caption);
      setCategory(image.category);
      setError(null);
    }
  }, [image]);

  const save = useMutation({
    mutationFn: () => updateGalleryImage(image!.id, { caption: caption.trim(), category }),
    onSuccess: () => {
      toast.success("Photograph details saved.");
      onClose();
    },
    onError: (e) => setError(getErrorMessage(e)),
  });

  return (
    <Dialog open={image !== null} onOpenChange={(open) => (!open && !save.isPending ? onClose() : undefined)}>
      <DialogContent size="sm">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (caption.trim().length > 200) return setError("Keep the caption under 200 characters.");
            setError(null);
            save.mutate();
          }}
          noValidate
        >
          <DialogHeader title="Photograph details" />
          <DialogBody className="space-y-4">
            {image ? (
              <img src={image.image_url} alt="" className="max-h-56 w-full rounded-sm bg-sand object-contain" />
            ) : null}
            <TextField
              label="Caption"
              value={caption}
              onChange={setCaption}
              hint="Shown with the photograph and read aloud by screen readers. Say what the picture shows."
              maxLength={200}
              optional
            />
            <Field label="Category">
              {(p) => (
                <Select {...p} value={category} onChange={(e) => setCategory(e.target.value as GalleryCategory)}>
                  {galleryCategories.map((value) => (
                    <option key={value} value={value}>
                      {galleryCategoryLabels[value]}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <FormError message={error} />
          </DialogBody>
          <DialogFooter>
            <Button variant="ghost" onClick={onClose} disabled={save.isPending}>
              Cancel
            </Button>
            <Button type="submit" loading={save.isPending}>
              Save details
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function GallerySection() {
  const gallery = useGallery();
  const [filter, setFilter] = React.useState<CategoryFilter>("all");
  const [editing, setEditing] = React.useState<GalleryImage | null>(null);
  const [deleting, setDeleting] = React.useState<GalleryImage | null>(null);

  const images = React.useMemo(() => gallery.data ?? [], [gallery.data]);
  const visible = filter === "all" ? images : images.filter((image) => image.category === filter);
  const publishedCount = images.filter((image) => image.is_published && !image.is_sample).length;

  const togglePublished = useMutation({
    mutationFn: (image: GalleryImage) => updateGalleryImage(image.id, { is_published: !image.is_published }),
    onSuccess: (_result, image) =>
      toast.success(image.is_published ? "Photograph hidden from the website." : "Photograph published."),
    onError: (e) => toast.error(getErrorMessage(e)),
  });

  const reorder = useMutation({
    mutationFn: ({ image, neighbour, where }: { image: GalleryImage; neighbour: GalleryImage; where: "before" | "after" }) =>
      reorderGallery(
        moveBeside(
          images.map((item) => item.id),
          image.id,
          neighbour.id,
          where,
        ),
        images,
      ),
    onError: (e) => toast.error(getErrorMessage(e, "The order could not be saved.")),
  });

  return (
    <div>
      <SectionHeading
        title="Gallery"
        description="Photographs of the waterfront, the rooms, dining and events. The gallery page shows published photographs in the order below."
        viewHref="/gallery"
      />

      <div className="space-y-6">
        <UploadPanel images={images} />

        {gallery.isPending ? (
          <LoadingBlock label="Loading the gallery" />
        ) : gallery.isError ? (
          <ErrorState error={gallery.error} onRetry={() => void gallery.refetch()} />
        ) : images.length === 0 ? (
          <Card>
            <EmptyState
              title="No photographs yet"
              description="The gallery page stays empty until you upload photographs of the venue. Bundled stock placeholders are never shown there."
            />
          </Card>
        ) : (
          <div>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="w-full sm:w-64">
                <Select
                  value={filter}
                  onChange={(e) => setFilter(e.target.value as CategoryFilter)}
                  aria-label="Show category"
                >
                  <option value="all">All categories ({images.length})</option>
                  {galleryCategories.map((value) => (
                    <option key={value} value={value}>
                      {galleryCategoryLabels[value]} ({images.filter((image) => image.category === value).length})
                    </option>
                  ))}
                </Select>
              </div>
              <p className="tnum text-[13px] text-muted">
                {plural(images.length, "photograph")}, {publishedCount} shown on the website
              </p>
            </div>

            {visible.length === 0 ? (
              <Card>
                <EmptyState
                  title="Nothing in this category"
                  description="Choose another category, or upload photographs to this one."
                  action={
                    <Button variant="outline" size="sm" onClick={() => setFilter("all")}>
                      Show all categories
                    </Button>
                  }
                />
              </Card>
            ) : (
              <ul
                className={cn(
                  "grid grid-cols-1 gap-4 transition-opacity sm:grid-cols-2 xl:grid-cols-3",
                  reorder.isPending && "opacity-60",
                )}
              >
                {visible.map((image, index) => {
                  const previous = visible[index - 1];
                  const next = visible[index + 1];
                  return (
                    <li key={image.id} className="overflow-hidden rounded-md border border-line bg-white">
                      <div className="relative aspect-[4/3] bg-sand">
                        <img
                          src={image.image_url}
                          alt={image.caption}
                          loading="lazy"
                          className={cn("size-full object-cover", !image.is_published && "opacity-55")}
                        />
                        <div className="absolute left-2 top-2 flex flex-wrap gap-1.5">
                          {image.is_sample ? <SampleBadge className="bg-white" /> : null}
                          {!image.is_published ? <Badge tone="neutral">Hidden</Badge> : null}
                        </div>
                      </div>
                      <div className="space-y-3 p-3">
                        <div className="min-h-10">
                          <p className={cn("text-sm leading-snug", image.caption ? "text-charcoal" : "text-faint")}>
                            {image.caption || "No caption"}
                          </p>
                          <p className="mt-0.5 text-xs text-muted">
                            {galleryCategoryLabels[image.category]}
                            {image.is_sample ? " · not shown to visitors" : ""}
                          </p>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <label className="flex items-center gap-2 text-[13px] text-charcoal">
                            <Switch
                              checked={image.is_published}
                              onCheckedChange={() => togglePublished.mutate(image)}
                              disabled={togglePublished.isPending}
                              aria-label={`Published: ${image.caption || "photograph"}`}
                            />
                            Published
                          </label>
                          <div className="flex items-center gap-0.5">
                            <Tooltip label="Move earlier">
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                disabled={!previous || reorder.isPending}
                                onClick={() => previous && reorder.mutate({ image, neighbour: previous, where: "before" })}
                                aria-label="Move earlier"
                              >
                                <ArrowLeft aria-hidden />
                              </Button>
                            </Tooltip>
                            <Tooltip label="Move later">
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                disabled={!next || reorder.isPending}
                                onClick={() => next && reorder.mutate({ image, neighbour: next, where: "after" })}
                                aria-label="Move later"
                              >
                                <ArrowRight aria-hidden />
                              </Button>
                            </Tooltip>
                            <Tooltip label="Edit caption and category">
                              <Button variant="ghost" size="icon-sm" onClick={() => setEditing(image)} aria-label="Edit caption and category">
                                <Pencil aria-hidden />
                              </Button>
                            </Tooltip>
                            <Tooltip label="Delete">
                              <Button variant="ghost" size="icon-sm" onClick={() => setDeleting(image)} aria-label="Delete photograph">
                                <Trash2 aria-hidden />
                              </Button>
                            </Tooltip>
                          </div>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
      </div>

      <EditImageDialog image={editing} onClose={() => setEditing(null)} />
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => (open ? undefined : setDeleting(null))}
        title="Delete this photograph?"
        description="It is removed from the gallery and its file is deleted from storage. This cannot be undone."
        confirmLabel="Delete photograph"
        tone="danger"
        onConfirm={async () => {
          if (!deleting) return;
          await deleteGalleryImage(deleting);
          toast.success("Photograph deleted.");
        }}
      />
    </div>
  );
}
