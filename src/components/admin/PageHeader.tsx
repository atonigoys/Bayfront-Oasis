import { ArrowLeft } from "lucide-react";
import * as React from "react";
import { Link } from "react-router";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { cn } from "@/lib/utils";

interface PageHeaderProps {
  title: string;
  /** One sentence on what this page is for or what it currently shows. */
  description?: React.ReactNode;
  /** Buttons for the page's main actions, right-aligned. */
  actions?: React.ReactNode;
  /** A "back to list" link shown above the title on detail pages. */
  back?: { to: string; label: string };
  /** Badges or status shown beside the title. */
  meta?: React.ReactNode;
  className?: string;
}

export function PageHeader({ title, description, actions, back, meta, className }: PageHeaderProps) {
  useDocumentTitle(title);
  return (
    <header className={cn("mb-6 border-b border-line pb-5 no-print", className)}>
      {back ? (
        <Link
          to={back.to}
          className="mb-3 inline-flex items-center gap-1.5 text-[13px] text-muted transition-colors hover:text-espresso"
        >
          <ArrowLeft className="size-3.5" aria-hidden />
          {back.label}
        </Link>
      ) : null}
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div className="min-w-0 flex-1 basis-80">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <h1 className="font-serif text-[2rem] leading-tight text-espresso sm:text-[2.375rem]">{title}</h1>
            {meta}
          </div>
          {description ? <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-muted">{description}</p> : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
    </header>
  );
}

/** A single row of filters above the content it scopes. */
export function FilterBar({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("mb-4 flex flex-wrap items-center gap-2 no-print", className)} {...props} />;
}
