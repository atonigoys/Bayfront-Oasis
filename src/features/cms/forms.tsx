import { ExternalLink } from "lucide-react";
import * as React from "react";
import { useBlocker } from "react-router";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Field, FormError } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { cn } from "@/lib/utils";

// ---------------------------------------------------------------------------
// Drafts: edit a copy of what is saved, and know when the two differ
// ---------------------------------------------------------------------------

/** Structural equality for the plain JSON values these forms hold. */
export function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a === null || b === null || typeof a !== "object" || typeof b !== "object") return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((value, index) => deepEqual(value, b[index]));
  }
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  const keys = new Set([...Object.keys(left), ...Object.keys(right)]);
  for (const key of keys) {
    if (!deepEqual(left[key], right[key])) return false;
  }
  return true;
}

export interface Draft<T> {
  draft: T;
  /** True when the draft differs from what is saved. */
  dirty: boolean;
  setDraft: React.Dispatch<React.SetStateAction<T>>;
  /** Change some fields of the draft. */
  patch: (changes: Partial<T>) => void;
  /** Throw away unsaved edits. */
  reset: () => void;
}

/**
 * A working copy of `saved`. When the saved value changes underneath (after a
 * save, or a refresh from the server) an untouched draft follows it; a draft
 * with unsaved edits is left alone.
 */
export function useDraft<T>(saved: T): Draft<T> {
  const [state, setState] = React.useState({ draft: saved, baseline: saved });

  let current = state;
  if (!deepEqual(saved, state.baseline)) {
    const untouched = deepEqual(state.draft, state.baseline);
    current = { draft: untouched ? saved : state.draft, baseline: saved };
    setState(current);
  }

  const setDraft = React.useCallback<React.Dispatch<React.SetStateAction<T>>>((next) => {
    setState((previous) => ({
      ...previous,
      draft: typeof next === "function" ? (next as (value: T) => T)(previous.draft) : next,
    }));
  }, []);

  const patch = React.useCallback(
    (changes: Partial<T>) => setState((previous) => ({ ...previous, draft: { ...previous.draft, ...changes } })),
    [],
  );

  const reset = React.useCallback(() => setState((previous) => ({ ...previous, draft: previous.baseline })), []);

  return {
    draft: current.draft,
    dirty: !deepEqual(current.draft, current.baseline),
    setDraft,
    patch,
    reset,
  };
}

// ---------------------------------------------------------------------------
// Unsaved changes: one guard per page, fed by every form on it
// ---------------------------------------------------------------------------

const UnsavedContext = React.createContext<((id: string, dirty: boolean) => void) | null>(null);

/**
 * Wrap a page that contains editable forms. While any form inside has unsaved
 * edits, leaving the page (or the tab) asks for confirmation first.
 */
export function UnsavedChangesGuard({ children }: { children: React.ReactNode }) {
  const [dirtyIds, setDirtyIds] = React.useState<ReadonlySet<string>>(new Set());

  const report = React.useCallback((id: string, dirty: boolean) => {
    setDirtyIds((previous) => {
      if (previous.has(id) === dirty) return previous;
      const next = new Set(previous);
      if (dirty) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);

  const anyDirty = dirtyIds.size > 0;
  const blocker = useBlocker(anyDirty);

  React.useEffect(() => {
    if (!anyDirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [anyDirty]);

  // A blocked navigation with nothing left to lose can simply continue.
  React.useEffect(() => {
    if (blocker.state === "blocked" && !anyDirty) blocker.proceed();
  }, [blocker, anyDirty]);

  // Set once "leave" is chosen, so closing the dialog afterwards does not cancel the navigation.
  const leaving = React.useRef(false);
  React.useEffect(() => {
    if (blocker.state === "unblocked") leaving.current = false;
  }, [blocker.state]);

  return (
    <UnsavedContext.Provider value={report}>
      {children}
      <ConfirmDialog
        open={blocker.state === "blocked"}
        onOpenChange={(open) => {
          if (!open && !leaving.current && blocker.state === "blocked") blocker.reset();
        }}
        title="Leave without saving?"
        description="You have changes on this page that have not been saved. If you leave now they will be lost."
        confirmLabel="Leave without saving"
        cancelLabel="Stay on this page"
        tone="danger"
        onConfirm={() => {
          if (blocker.state === "blocked") {
            leaving.current = true;
            blocker.proceed();
          }
        }}
      />
    </UnsavedContext.Provider>
  );
}

/** Tells the page's guard whether this form currently has unsaved edits. */
export function useUnsavedFlag(dirty: boolean): void {
  const report = React.useContext(UnsavedContext);
  const id = React.useId();
  React.useEffect(() => {
    report?.(id, dirty);
    return () => report?.(id, false);
  }, [report, id, dirty]);
}

// ---------------------------------------------------------------------------
// Form furniture
// ---------------------------------------------------------------------------

/** The Save / Discard row at the foot of a form, with the unsaved-changes state. */
export function SaveBar({
  dirty,
  saving,
  onDiscard,
  error,
  saveLabel = "Save changes",
  className,
}: {
  dirty: boolean;
  saving: boolean;
  onDiscard: () => void;
  error?: string | null;
  saveLabel?: string;
  className?: string;
}) {
  return (
    <div className={cn("space-y-3", className)}>
      <FormError message={error} />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" loading={saving} disabled={!dirty}>
          {saveLabel}
        </Button>
        <Button variant="ghost" onClick={onDiscard} disabled={!dirty || saving}>
          Discard changes
        </Button>
        <p className="text-[13px] text-muted" role="status">
          {saving ? "Saving…" : dirty ? "You have unsaved changes." : "All changes saved."}
        </p>
      </div>
    </div>
  );
}

interface TextFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string | null;
  hint?: React.ReactNode;
  optional?: boolean;
  maxLength?: number;
  placeholder?: string;
  type?: "text" | "email" | "url" | "tel" | "date";
  autoComplete?: string;
  inputMode?: React.HTMLAttributes<HTMLInputElement>["inputMode"];
  min?: string;
  max?: string;
  disabled?: boolean;
  className?: string;
}

/** A labelled single-line text input bound to a string. */
export function TextField({ label, value, onChange, error, hint, optional, className, ...input }: TextFieldProps) {
  return (
    <Field label={label} error={error} hint={hint} optional={optional} className={className}>
      {(p) => <Input {...p} {...input} value={value} onChange={(e) => onChange(e.target.value)} />}
    </Field>
  );
}

interface TextAreaFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string | null;
  hint?: React.ReactNode;
  optional?: boolean;
  maxLength?: number;
  rows?: number;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}

/** A labelled multi-line text input bound to a string, with a character count when a limit applies. */
export function TextAreaField({
  label,
  value,
  onChange,
  error,
  hint,
  optional,
  maxLength,
  className,
  ...textarea
}: TextAreaFieldProps) {
  const count = maxLength ? `${value.length.toLocaleString("en-PH")} of ${maxLength.toLocaleString("en-PH")} characters` : null;
  const combinedHint = hint && count ? (
    <>
      {hint} <span className="tnum text-faint">· {count}</span>
    </>
  ) : (
    (hint ?? (count ? <span className="tnum">{count}</span> : undefined))
  );
  return (
    <Field label={label} error={error} hint={combinedHint} optional={optional} className={className}>
      {(p) => (
        <Textarea {...p} {...textarea} maxLength={maxLength} value={value} onChange={(e) => onChange(e.target.value)} />
      )}
    </Field>
  );
}

/** Caption for a control that is not a single input, such as an image uploader. Looks like a field label. */
export function FieldCaption({ children, className }: { children: React.ReactNode; className?: string }) {
  return <p className={cn("text-[13px] font-medium text-charcoal", className)}>{children}</p>;
}

/** Heading for one section of the content manager, with a link to the page it controls. */
export function SectionHeading({
  title,
  description,
  viewHref,
  viewLabel = "View on website",
  actions,
}: {
  title: string;
  description?: React.ReactNode;
  /** Path on the public site, e.g. "/about". */
  viewHref?: string;
  viewLabel?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        <h2 className="font-serif text-2xl leading-tight text-espresso">{title}</h2>
        {description ? <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted">{description}</p> : null}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {actions}
        {viewHref ? (
          <Button asChild variant="outline" size="sm">
            <a href={viewHref} target="_blank" rel="noopener">
              <ExternalLink aria-hidden />
              {viewLabel}
            </a>
          </Button>
        ) : null}
      </div>
    </div>
  );
}

/** Shared rules for the short checks these forms make before saving. */
export const rules = {
  required(value: string, message: string): string | null {
    return value.trim() === "" ? message : null;
  },
  maxLength(value: string, max: number, what: string): string | null {
    return value.trim().length > max ? `Keep ${what} under ${max.toLocaleString("en-PH")} characters.` : null;
  },
  email(value: string): string | null {
    const trimmed = value.trim();
    if (trimmed === "") return null;
    return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(trimmed) ? null : "Enter a valid email address.";
  },
  url(value: string): string | null {
    const trimmed = value.trim();
    if (trimmed === "") return null;
    try {
      const parsed = new URL(trimmed);
      return parsed.protocol === "https:" || parsed.protocol === "http:" ? null : "Start the link with https://";
    } catch {
      return "Enter the full link, starting with https://";
    }
  },
  /** A link shown on the website: a full https:// address, or a page of this site such as /events. */
  link(value: string): string | null {
    const trimmed = value.trim();
    if (trimmed === "" || /^\/[^/\s]?\S*$/.test(trimmed)) return null;
    return rules.url(trimmed);
  },
  phone(value: string): string | null {
    const trimmed = value.trim();
    if (trimmed === "") return null;
    return trimmed.replace(/\D/g, "").length >= 7 ? null : "Enter a valid contact number.";
  },
};

/** Removes the empty entries of an errors record; returns null when nothing is wrong. */
export function collectErrors<K extends string>(errors: Record<K, string | null>): Partial<Record<K, string>> | null {
  const found: Partial<Record<K, string>> = {};
  let any = false;
  for (const key of Object.keys(errors) as K[]) {
    const message = errors[key];
    if (message) {
      found[key] = message;
      any = true;
    }
  }
  return any ? found : null;
}
