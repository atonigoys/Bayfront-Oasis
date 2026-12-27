import "@fontsource-variable/newsreader/opsz.css";
import "@fontsource-variable/public-sans";
import "@/index.css";

import * as React from "react";
import { createRoot } from "react-dom/client";
import { cn } from "@/lib/utils";
import { AdminHours } from "./AdminHours";
import { Kiosk } from "./Kiosk";
import { PREVIEW_PIN } from "./logic";
import { usePreviewData } from "./store";

type View = "clock" | "admin";
const viewFromHash = (): View => (window.location.hash === "#admin" ? "admin" : "clock");

function Preview() {
  const { employees, shifts, update, saveEmployees, reset } = usePreviewData();
  const [view, setView] = React.useState<View>(viewFromHash);

  React.useEffect(() => {
    const onHash = () => setView(viewFromHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-line-strong bg-white px-4 py-2 text-[13px]">
        <nav aria-label="Preview screens" className="flex gap-1">
          {(
            [
              ["clock", "Staff tablet"],
              ["admin", "Admin view"],
            ] as const
          ).map(([value, label]) => (
            <a
              key={value}
              href={`#${value}`}
              aria-current={view === value ? "page" : undefined}
              className={cn("rounded-sm px-3 py-2 font-medium", view === value ? "bg-sand text-espresso" : "text-muted hover:bg-sand")}
            >
              {label}
            </a>
          ))}
        </nav>
        <p className="text-muted">
          Preview with made-up staff. Every PIN is <strong className="font-semibold text-charcoal">{PREVIEW_PIN}</strong>.
        </p>
        <button type="button" onClick={reset} className="ml-auto rounded-sm px-2 py-2 font-medium text-gold-deep hover:underline">
          Reset sample data
        </button>
      </header>
      {view === "clock" ? <Kiosk employees={employees} shifts={shifts} update={update} /> : <AdminHours employees={employees} shifts={shifts} update={update} saveEmployees={saveEmployees} />}
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <Preview />
  </React.StrictMode>,
);
