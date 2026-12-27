import * as React from "react";
import { Link } from "react-router";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { BRAND, stockImages } from "@/lib/constants";

/** The frame for sign-in and first-time setup: the form on ivory, the bay beside it. */
export function AuthShell({
  title,
  description,
  children,
}: {
  title: string;
  description?: React.ReactNode;
  children: React.ReactNode;
}) {
  useDocumentTitle(title);
  return (
    <div className="paper grid min-h-dvh bg-ivory lg:grid-cols-[minmax(0,30rem)_1fr]">
      <div className="flex flex-col px-6 py-8 sm:px-12 lg:py-12">
        <Link to="/" className="mt-8 flex w-full max-w-sm items-center justify-center gap-3 lg:mt-12" aria-label={`${BRAND.name}, home`}>
          <img src={BRAND.emblem} alt="" width={56} height={56} className="size-12 shrink-0 sm:size-14" />
          <img src={BRAND.wordmark} alt="" width={1400} height={272} className="h-auto w-[13rem] sm:w-[15rem]" />
        </Link>
        <div className="my-auto w-full max-w-sm pb-24 pt-8">
          <h1 className="font-serif text-[2rem] leading-tight text-espresso">{title}</h1>
          {description ? <div className="mt-2 text-sm leading-relaxed text-muted">{description}</div> : null}
          <div className="mt-8">{children}</div>
        </div>
        <p className="text-xs text-faint">{BRAND.legalName}</p>
      </div>
      <div className="relative hidden lg:block">
        <img src={stockImages.hero} alt="" className="absolute inset-0 size-full object-cover" />
        <div className="absolute inset-0 bg-espresso/35" aria-hidden />
      </div>
    </div>
  );
}
