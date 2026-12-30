import * as React from "react";
import { useLocation } from "react-router";
import { POLICIES_UPDATED, useContactInfo } from "@/components/site/content";
import { ContactDetails, PageIntro, TextLink } from "@/components/site/parts";
import { PolicyArticle, PolicyBar } from "@/components/site/PolicyDocument";
import { useBusinessSettings } from "@/features/content/api";
import { usePageMeta } from "@/hooks/usePageMeta";
import { BRAND } from "@/lib/constants";
import { privacyPolicy } from "./policies/privacy";
import { reservationPolicy } from "./policies/reservation";
import { termsOfUse } from "./policies/terms";

const introduction =
  "Our reservation policy, privacy policy and terms of use, together on one page. Use the bar above to jump to the one you need.";

export default function PoliciesPage() {
  usePageMeta({
    title: "Policies",
    description: "The reservation policy, privacy policy and terms of use for Bayfront Oasis.",
  });
  const { hash } = useLocation();
  const { settings } = useBusinessSettings();
  const contact = useContactInfo();
  const legalName = settings.legal_name?.trim() || BRAND.legalName;
  const all = [reservationPolicy, privacyPolicy(legalName), termsOfUse(legalName)];

  // A link from another page names the policy to open at. The page loads after the
  // link is followed, so the jump is made here once the policies are on screen.
  React.useEffect(() => {
    if (!hash) return;
    document.getElementById(decodeURIComponent(hash.slice(1)))?.scrollIntoView();
  }, [hash]);

  return (
    <>
      <PolicyBar />
      <PageIntro heading="Policies" body={introduction}>
        <p className="mt-4 text-[15px] text-muted">Last updated: {POLICIES_UPDATED}</p>
      </PageIntro>

      {all.map((policy) => (
        <PolicyArticle key={policy.id} policy={policy} />
      ))}

      <section aria-labelledby="policy-questions" className="container-site border-t border-line-strong py-14 lg:py-20">
        <h2 id="policy-questions" className="display text-[clamp(2rem,4.4vw,3.25rem)] text-espresso">
          Questions
        </h2>
        <p className="mt-4 max-w-[60ch] text-lg leading-relaxed text-muted">
          For anything about a reservation, these policies or your personal information, contact our team.
        </p>
        {contact.phone || contact.email || contact.address ? (
          <ContactDetails info={contact} showHours={false} className="mt-8" />
        ) : null}
        <p className="mt-8">
          <TextLink to="/contact">Go to the contact page</TextLink>
        </p>
      </section>
    </>
  );
}
