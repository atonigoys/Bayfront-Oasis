import * as React from "react";
import { toast } from "sonner";
import { getErrorMessage } from "@/lib/errors";
import { openReceipt } from "./api";

/**
 * Opens an expense's supporting document in a new tab. Call `open` directly
 * from a click handler: the tab has to be created while the click is still
 * being handled, or browsers block it as a pop-up.
 */
export function useOpenReceipt() {
  const [openingPath, setOpeningPath] = React.useState<string | null>(null);

  const open = React.useCallback((path: string) => {
    setOpeningPath(path);
    openReceipt(path)
      .catch((error) => toast.error(`The document could not be opened. ${getErrorMessage(error)}`))
      .finally(() => setOpeningPath(null));
  }, []);

  return { open, openingPath };
}
