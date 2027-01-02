import * as React from "react";
import { fullTitle } from "@/lib/seo";

/** Sets the browser tab title: "Reservations · Bayfront Oasis". */
export function useDocumentTitle(title?: string | null): void {
  React.useEffect(() => {
    document.title = fullTitle(title);
  }, [title]);
}
