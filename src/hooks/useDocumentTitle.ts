import * as React from "react";
import { BRAND } from "@/lib/constants";

/** Sets the browser tab title: "Reservations · Bayfront Oasis". */
export function useDocumentTitle(title?: string | null): void {
  React.useEffect(() => {
    document.title = title ? `${title} · ${BRAND.name}` : `${BRAND.name} · Events Place & Resto Bar`;
  }, [title]);
}
