import * as React from "react";
import { toast } from "sonner";
import { useSiteContent } from "@/features/content/api";
import type { SiteContentKey, SiteContentMap } from "@/features/content/defaults";
import { getErrorMessage } from "@/lib/errors";
import { saveSiteContent } from "./api";
import { type Draft, useDraft, useUnsavedFlag } from "./forms";

type ImageField<T> = { [F in keyof T]-?: T[F] extends string | null | undefined ? F : never }[keyof T];

export interface ContentForm<K extends SiteContentKey> extends Draft<SiteContentMap[K]> {
  /** What is currently stored and shown on the website. */
  saved: SiteContentMap[K];
  saving: boolean;
  error: string | null;
  setError: (message: string | null) => void;
  /** Saves the draft. Resolves to true when it was stored. */
  save: (successMessage: string) => Promise<boolean>;
  /**
   * Stores a new image straight away, without publishing any other unsaved
   * edits. Uploading replaces the previous file in storage, so an image change
   * cannot wait for "Save changes" the way text can. Resolves to whether it was saved.
   */
  saveImage: (field: ImageField<SiteContentMap[K]>, url: string | null) => Promise<boolean>;
}

/** Draft, validation state and saving for one `site_content` key. */
export function useContentForm<K extends SiteContentKey>(key: K): ContentForm<K> {
  const { content } = useSiteContent();
  const saved = content[key];
  const form = useDraft(saved);
  useUnsavedFlag(form.dirty);

  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function save(successMessage: string): Promise<boolean> {
    setSaving(true);
    setError(null);
    try {
      await saveSiteContent(key, form.draft);
      toast.success(successMessage);
      return true;
    } catch (e) {
      setError(getErrorMessage(e));
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function saveImage(field: ImageField<SiteContentMap[K]>, url: string | null): Promise<boolean> {
    const change = { [field]: url } as unknown as Partial<SiteContentMap[K]>;
    form.patch(change);
    try {
      await saveSiteContent(key, { ...saved, ...change });
      toast.success(url ? "Image saved. It is live on the website." : "Image removed. The placeholder is shown again.");
      return true;
    } catch (e) {
      // The draft keeps the new image, so "Save changes" can retry. The old file is kept meanwhile.
      toast.error(getErrorMessage(e, "The image could not be saved."));
      return false;
    }
  }

  return { ...form, saved, saving, error, setError, save, saveImage };
}
