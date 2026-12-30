import * as React from "react";
import { Link } from "react-router";
import { policies, type PolicyId } from "./content";

/** A link inside policy text. */
export const policyLink = "font-medium text-gold-deep underline underline-offset-4 hover:no-underline";

/** Sections stop below the site navigation and the policy bar when jumped to. */
const jumpOffset = "scroll-mt-[calc(var(--header-h)+4.5rem)]";

export interface PolicySection {
  /** With the policy's id, the address of the section: /policies#privacy-your-rights. */
  id: string;
  heading: string;
  body: React.ReactNode;
}

export interface Policy {
  /** The address of the policy on the page: /policies#privacy. */
  id: PolicyId;
  heading: string;
  introduction: string;
  sections: PolicySection[];
}

/** The bar under the site navigation that jumps to each policy. It stays in view while reading. */
export function PolicyBar() {
  return (
    <nav
      aria-label="Policies"
      className="no-print sticky top-[var(--header-h)] z-30 border-b border-line bg-sand/95 backdrop-blur-sm"
    >
      <ul className="container-site scrollbar-quiet flex gap-x-8 overflow-x-auto">
        {policies.map((item) => (
          <li key={item.id} className="shrink-0">
            <Link
              to={item.to}
              className="block whitespace-nowrap border-b-2 border-transparent py-4 text-[15px] text-charcoal transition-colors hover:border-gold-deep hover:text-espresso"
            >
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** One policy: its heading, a list of its sections to jump to, and the sections themselves. */
export function PolicyArticle({ policy }: { policy: Policy }) {
  const headingId = `${policy.id}-heading`;
  return (
    <article
      id={policy.id}
      aria-labelledby={headingId}
      className={`${jumpOffset} container-site border-t border-line-strong py-14 lg:py-20`}
    >
      <h2 id={headingId} className="display max-w-[18ch] text-[clamp(2rem,4.4vw,3.25rem)] text-espresso">
        {policy.heading}
      </h2>
      <p className="mt-4 max-w-[60ch] text-lg leading-relaxed text-muted">{policy.introduction}</p>

      <div className="mt-10 grid gap-10 lg:grid-cols-12 lg:gap-16">
        <nav aria-label={`${policy.heading} sections`} className="lg:col-span-4">
          <div className="lg:sticky lg:top-[calc(var(--header-h)+5.5rem)]">
            <p className="font-serif text-xl text-espresso">In this policy</p>
            <ol className="mt-4 space-y-2.5 text-[15px]">
              {policy.sections.map((section) => (
                <li key={section.id}>
                  <Link to={`/policies#${policy.id}-${section.id}`} className="link-quiet pb-0.5 text-charcoal">
                    {section.heading}
                  </Link>
                </li>
              ))}
            </ol>
          </div>
        </nav>

        <div className="lg:col-span-7 lg:col-start-6">
          {policy.sections.map((section) => {
            const id = `${policy.id}-${section.id}`;
            return (
              <section
                key={section.id}
                id={id}
                aria-labelledby={`${id}-heading`}
                className={`${jumpOffset} border-t border-line py-8 first:border-t-0 first:pt-0 last:pb-0`}
              >
                <h3 id={`${id}-heading`} className="font-serif text-[1.6rem] leading-tight text-espresso">
                  {section.heading}
                </h3>
                <div className="mt-4 max-w-[64ch] space-y-4 text-[17px] leading-relaxed text-charcoal [&_li]:pl-1 [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-5">
                  {section.body}
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </article>
  );
}
