import { X } from "lucide-react";
import { AlertDialog as AlertPrimitive, Dialog as DialogPrimitive } from "radix-ui";
import * as React from "react";
import { getErrorMessage } from "@/lib/errors";
import { cn } from "@/lib/utils";
import { Button } from "./button";
import { Textarea } from "./input";

const overlayClass =
  "dialog-overlay fixed inset-0 z-50 bg-espresso-deep/55 data-[state=open]:animate-fade-in data-[state=closed]:animate-fade-out";

export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;

const sizes = {
  sm: "max-w-md",
  md: "max-w-xl",
  lg: "max-w-3xl",
  xl: "max-w-5xl",
} as const;

interface DialogContentProps extends React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> {
  size?: keyof typeof sizes;
  /** Hide the corner close button (the dialog still closes with Escape). */
  hideClose?: boolean;
}

export const DialogContent = React.forwardRef<HTMLDivElement, DialogContentProps>(
  ({ className, children, size = "md", hideClose, ...props }, ref) => (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className={overlayClass} />
      <div className="pointer-events-none fixed inset-0 z-50 grid place-items-end overflow-y-auto sm:place-items-center sm:p-6">
        <DialogPrimitive.Content
          ref={ref}
          className={cn(
            "pointer-events-auto relative flex max-h-[92dvh] w-full flex-col rounded-t-lg bg-white shadow-raised outline-none sm:max-h-[88dvh] sm:rounded-md",
            "data-[state=open]:animate-rise-in data-[state=closed]:animate-fade-out",
            sizes[size],
            className,
          )}
          {...props}
        >
          {children}
          {hideClose ? null : (
            <DialogPrimitive.Close
              className="absolute right-3 top-3 grid size-8 place-items-center rounded-sm text-muted transition-colors hover:bg-sand hover:text-charcoal"
              aria-label="Close"
            >
              <X className="size-4" aria-hidden />
            </DialogPrimitive.Close>
          )}
        </DialogPrimitive.Content>
      </div>
    </DialogPrimitive.Portal>
  ),
);
DialogContent.displayName = "DialogContent";

export function DialogHeader({
  title,
  description,
  className,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("shrink-0 border-b border-line px-5 pb-4 pt-5 pr-14 sm:px-6", className)}>
      <DialogPrimitive.Title className="font-serif text-xl leading-snug text-espresso">{title}</DialogPrimitive.Title>
      {description ? (
        <DialogPrimitive.Description className="mt-1 text-[13px] leading-snug text-muted">
          {description}
        </DialogPrimitive.Description>
      ) : (
        <DialogPrimitive.Description className="sr-only">{title}</DialogPrimitive.Description>
      )}
    </div>
  );
}

export function DialogBody({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("scrollbar-quiet min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-6", className)} {...props} />;
}

export function DialogFooter({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "flex shrink-0 flex-col-reverse gap-2 border-t border-line bg-ivory/60 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-end sm:px-6",
        className,
      )}
      {...props}
    />
  );
}

// ---------------------------------------------------------------------------
// Side panel
// ---------------------------------------------------------------------------

export const Sheet = DialogPrimitive.Root;
export const SheetTrigger = DialogPrimitive.Trigger;
export const SheetClose = DialogPrimitive.Close;

interface SheetContentProps extends React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> {
  side?: "right" | "left";
  width?: string;
}

export const SheetContent = React.forwardRef<HTMLDivElement, SheetContentProps>(
  ({ className, children, side = "right", width = "max-w-xl", ...props }, ref) => (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className={overlayClass} />
      <DialogPrimitive.Content
        ref={ref}
        className={cn(
          "fixed inset-y-0 z-50 flex w-full flex-col bg-white shadow-raised outline-none",
          side === "right"
            ? "right-0 data-[state=open]:animate-slide-in-right data-[state=closed]:animate-slide-out-right"
            : "left-0 data-[state=open]:animate-slide-in-left data-[state=closed]:animate-slide-out-left",
          width,
          className,
        )}
        {...props}
      >
        {children}
        <DialogPrimitive.Close
          className="absolute right-3 top-3 grid size-8 place-items-center rounded-sm text-muted transition-colors hover:bg-sand hover:text-charcoal"
          aria-label="Close"
        >
          <X className="size-4" aria-hidden />
        </DialogPrimitive.Close>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  ),
);
SheetContent.displayName = "SheetContent";

export { DialogHeader as SheetHeader, DialogBody as SheetBody, DialogFooter as SheetFooter };

// ---------------------------------------------------------------------------
// Confirmation
// ---------------------------------------------------------------------------

interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: React.ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  /** "danger" for actions that remove or void something. */
  tone?: "default" | "danger";
  /** Ask for a written reason (voids, refunds, cancellations). The text is passed to onConfirm. */
  reason?: { label: string; placeholder?: string; required?: boolean };
  /** Resolve to close the dialog; throw to keep it open and show the message. */
  onConfirm: (reason: string) => Promise<unknown> | unknown;
}

/** A blocking "are you sure" for consequential actions, optionally collecting a reason. */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  cancelLabel = "Cancel",
  tone = "default",
  reason,
  onConfirm,
}: ConfirmDialogProps) {
  const [text, setText] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const reasonId = React.useId();

  React.useEffect(() => {
    if (open) {
      setText("");
      setError(null);
      setBusy(false);
    }
  }, [open]);

  const needsReason = Boolean(reason && reason.required !== false);
  const canConfirm = !busy && (!needsReason || text.trim().length >= 3);

  async function handleConfirm(event: React.MouseEvent) {
    event.preventDefault();
    if (!canConfirm) return;
    setBusy(true);
    setError(null);
    try {
      await onConfirm(text.trim());
      onOpenChange(false);
    } catch (e) {
      setError(getErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AlertPrimitive.Root open={open} onOpenChange={(next) => (busy ? undefined : onOpenChange(next))}>
      <AlertPrimitive.Portal>
        <AlertPrimitive.Overlay className={overlayClass} />
        <div className="pointer-events-none fixed inset-0 z-50 grid place-items-center overflow-y-auto p-4">
          <AlertPrimitive.Content
            className="pointer-events-auto w-full max-w-md rounded-md bg-white p-6 shadow-raised outline-none data-[state=open]:animate-rise-in data-[state=closed]:animate-fade-out"
          >
            <AlertPrimitive.Title className="font-serif text-xl leading-snug text-espresso">{title}</AlertPrimitive.Title>
            <AlertPrimitive.Description asChild>
              <div className="mt-2 text-sm leading-relaxed text-muted">{description}</div>
            </AlertPrimitive.Description>

            {reason ? (
              <div className="mt-4 space-y-1.5">
                <label htmlFor={reasonId} className="block text-[13px] font-medium text-charcoal">
                  {reason.label}
                </label>
                <Textarea
                  id={reasonId}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder={reason.placeholder}
                  rows={2}
                  maxLength={300}
                  autoFocus
                />
              </div>
            ) : null}

            {error ? (
              <p role="alert" className="mt-4 rounded-sm border border-danger/25 bg-danger-wash px-3 py-2 text-[13px] text-danger">
                {error}
              </p>
            ) : null}

            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <AlertPrimitive.Cancel asChild>
                <Button variant="outline" disabled={busy}>
                  {cancelLabel}
                </Button>
              </AlertPrimitive.Cancel>
              <Button
                variant={tone === "danger" ? "danger" : "primary"}
                onClick={handleConfirm}
                loading={busy}
                disabled={!canConfirm}
              >
                {confirmLabel}
              </Button>
            </div>
          </AlertPrimitive.Content>
        </div>
      </AlertPrimitive.Portal>
    </AlertPrimitive.Root>
  );
}
