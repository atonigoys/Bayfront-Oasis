import { Download } from "lucide-react";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader } from "@/components/ui/dialog";
import { ErrorState, LoadingBlock } from "@/components/ui/display";
import { downloadReceipt } from "./api";

export interface ReceiptDocument {
  path: string;
  name: string | null;
}

interface ReceiptViewerProps {
  /** The stored document to show. Kept after closing, so the window can fade out with its content. */
  document: ReceiptDocument | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Shows an expense's private document inside the dashboard, so no new tab or pop-up permission is needed. */
export function ReceiptViewer({ document, open, onOpenChange }: ReceiptViewerProps) {
  return (
    <Dialog open={open && document !== null} onOpenChange={onOpenChange}>
      <DialogContent size="lg">{document ? <ReceiptContent key={document.path} document={document} /> : null}</DialogContent>
    </Dialog>
  );
}

type Loaded = { state: "loading" } | { state: "error"; error: unknown } | { state: "ready"; url: string; isPdf: boolean };

function ReceiptContent({ document }: { document: ReceiptDocument }) {
  const [loaded, setLoaded] = React.useState<Loaded>({ state: "loading" });
  const [attempt, setAttempt] = React.useState(0);
  const name = document.name || "Attached document";

  React.useEffect(() => {
    let active = true;
    let url: string | null = null;
    setLoaded({ state: "loading" });
    downloadReceipt(document.path).then(
      (file) => {
        if (!active) return;
        url = URL.createObjectURL(file);
        setLoaded({ state: "ready", url, isPdf: file.type === "application/pdf" });
      },
      (error: unknown) => {
        if (active) setLoaded({ state: "error", error });
      },
    );
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [document.path, attempt]);

  return (
    <>
      <DialogHeader title="Supporting document" description={<span className="break-all">{name}</span>} />
      <DialogBody className="bg-sand">
        {loaded.state === "loading" ? <LoadingBlock className="min-h-60" label="Loading the document" /> : null}
        {loaded.state === "error" ? (
          <ErrorState error={loaded.error} onRetry={() => setAttempt((n) => n + 1)} title="The document could not be loaded" />
        ) : null}
        {loaded.state === "ready" && loaded.isPdf ? (
          <>
            <iframe src={loaded.url} title={name} className="h-[60dvh] w-full border-0 bg-white" />
            <p className="mt-3 text-[13px] text-muted">If the PDF does not appear here, download it instead.</p>
          </>
        ) : null}
        {loaded.state === "ready" && !loaded.isPdf ? (
          <img
            src={loaded.url}
            alt={`Supporting document: ${name}`}
            className="mx-auto max-h-[62dvh] max-w-full object-contain"
            onError={() => setLoaded({ state: "error", error: new Error("The file is not a readable image.") })}
          />
        ) : null}
      </DialogBody>
      {loaded.state === "ready" ? (
        <DialogFooter>
          <Button asChild variant="outline">
            <a href={loaded.url} download={document.name || document.path.split("/").pop()}>
              <Download aria-hidden />
              Download
            </a>
          </Button>
        </DialogFooter>
      ) : null}
    </>
  );
}
