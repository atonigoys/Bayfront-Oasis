import { ImagePlus, Trash2, Upload } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/display";
import { isStockImage } from "@/lib/constants";
import { getErrorMessage } from "@/lib/errors";
import { ACCEPTED_IMAGE_TYPES, removeUploadedImage, uploadImage, type UploadedImage } from "@/lib/images";
import { cn } from "@/lib/utils";

interface ImageUploadProps {
  /** The stored image URL, or null when none has been chosen. */
  value: string | null;
  /**
   * Called with the new image. Return (or resolve to) `false` when it could not be saved: the previous
   * file is then kept, because the saved record still points to it. It is deleted only after a save.
   */
  onChange: (url: string | null, uploaded?: UploadedImage) => void | boolean | Promise<void | boolean>;
  /** Folder inside the media bucket, e.g. "hero", "menu", "gallery". */
  folder: string;
  /** Shown when `value` is empty: the bundled placeholder the website falls back to. */
  placeholderUrl?: string;
  /** Preview shape. */
  aspect?: "video" | "square" | "wide" | "portrait";
  /** Longest side, in pixels, that uploads are scaled down to. */
  maxDimension?: number;
  disabled?: boolean;
  className?: string;
}

const aspects = {
  video: "aspect-[16/10]",
  square: "aspect-square",
  wide: "aspect-[21/9]",
  portrait: "aspect-[4/5]",
} as const;

/** Choose, preview, replace or remove one image. Uploads are resized before they are stored. */
export function ImageUpload({
  value,
  onChange,
  folder,
  placeholderUrl,
  aspect = "video",
  maxDimension = 2400,
  disabled,
  className,
}: ImageUploadProps) {
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [busy, setBusy] = React.useState(false);
  const [dragging, setDragging] = React.useState(false);

  const shown = value || placeholderUrl || null;
  const usingPlaceholder = !value && Boolean(placeholderUrl);

  /** Deletes the file that was shown before, once the change that replaced it has been saved. */
  function discardAfterSave(previous: string | null, outcome: void | boolean | Promise<void | boolean>) {
    if (!previous || isStockImage(previous)) return;
    void Promise.resolve(outcome).then(
      (saved) => (saved === false ? undefined : removeUploadedImage(previous)),
      () => undefined,
    );
  }

  async function handleFile(file: File | undefined) {
    if (!file || busy || disabled) return;
    setBusy(true);
    try {
      const uploaded = await uploadImage(file, folder, maxDimension);
      const previous = value;
      discardAfterSave(previous, onChange(uploaded.url, uploaded));
    } catch (e) {
      toast.error(getErrorMessage(e, "The image could not be uploaded."));
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  function handleRemove() {
    const previous = value;
    discardAfterSave(previous, onChange(null));
  }

  return (
    <div className={cn("space-y-2", className)}>
      <div
        className={cn(
          "relative overflow-hidden rounded-sm border bg-sand",
          aspects[aspect],
          dragging ? "border-gold-deep ring-2 ring-gold/30" : "border-line-strong",
        )}
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          void handleFile(e.dataTransfer.files?.[0]);
        }}
      >
        {shown ? (
          <img src={shown} alt="" className="size-full object-cover" />
        ) : (
          <div className="grid size-full place-items-center text-center text-[13px] text-muted">
            <span className="flex flex-col items-center gap-2 px-4">
              <ImagePlus className="size-6 text-faint" aria-hidden />
              Drop an image here, or choose a file
            </span>
          </div>
        )}
        {usingPlaceholder ? (
          <span className="absolute left-2 top-2 rounded-xs bg-espresso/85 px-2 py-0.5 text-xs text-ivory">
            Placeholder stock photo
          </span>
        ) : null}
        {busy ? (
          <div className="absolute inset-0 grid place-items-center bg-white/75">
            <span className="flex items-center gap-2 text-sm text-charcoal">
              <Spinner label="Uploading" />
              Uploading…
            </span>
          </div>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPTED_IMAGE_TYPES.join(",")}
          className="sr-only"
          tabIndex={-1}
          onChange={(e) => void handleFile(e.target.files?.[0])}
          disabled={disabled || busy}
        />
        <Button variant="outline" size="sm" onClick={() => inputRef.current?.click()} disabled={disabled || busy}>
          <Upload aria-hidden />
          {value ? "Replace image" : "Upload image"}
        </Button>
        {value ? (
          <Button variant="ghost" size="sm" onClick={handleRemove} disabled={disabled || busy}>
            <Trash2 aria-hidden />
            {placeholderUrl ? "Use placeholder" : "Remove"}
          </Button>
        ) : null}
        <span className="text-xs text-faint">JPEG, PNG or WebP. Saved as WebP; large photos are resized automatically.</span>
      </div>
    </div>
  );
}
