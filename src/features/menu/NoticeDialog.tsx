import * as React from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader } from "@/components/ui/dialog";

/**
 * Explains why something cannot be done, and offers the alternative when there is one.
 * Used where a record is still referenced by others and so is kept.
 */
export function NoticeDialog({
  open,
  onOpenChange,
  title,
  children,
  action,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  children: React.ReactNode;
  /** The alternative to offer, e.g. "Hide from website". Resolves, then the dialog closes. */
  action?: { label: string; onAction: () => Promise<unknown> | unknown };
}) {
  const [busy, setBusy] = React.useState(false);

  async function run() {
    if (!action) return;
    setBusy(true);
    try {
      await action.onAction();
      onOpenChange(false);
    } catch {
      // The caller reports the failure; the dialog stays open so the reader can retry.
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => (busy ? undefined : onOpenChange(next))}>
      <DialogContent size="sm">
        <DialogHeader title={title} />
        <DialogBody className="space-y-3 text-sm leading-relaxed text-muted">{children}</DialogBody>
        <DialogFooter>
          <Button variant={action ? "ghost" : "primary"} onClick={() => onOpenChange(false)} disabled={busy}>
            Close
          </Button>
          {action ? (
            <Button onClick={() => void run()} loading={busy}>
              {action.label}
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
