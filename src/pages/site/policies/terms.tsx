import { Link } from "react-router";
import { type Policy, policyLink } from "@/components/site/PolicyDocument";
import { BRAND } from "@/lib/constants";

export function termsOfUse(legalName: string): Policy {
  return {
    id: "terms",
    heading: "Terms of use",
    introduction: "The terms that apply when you use the Bayfront Oasis website.",
    sections: [
      {
        id: "about",
        heading: "About these terms",
        body: (
          <>
            <p>
              This website is run by {legalName} in Cataingan, Masbate, Philippines. By using it, you agree to these
              terms. If you do not agree, please do not use the website.
            </p>
            <p>
              The{" "}
              <Link to="/policies#reservation-policy" className={policyLink}>
                reservation policy
              </Link>{" "}
              and the{" "}
              <Link to="/policies#privacy" className={policyLink}>
                privacy policy
              </Link>{" "}
              on this page go with these terms.
            </p>
          </>
        ),
      },
      {
        id: "information",
        heading: "Information on the website",
        body: (
          <>
            <p>
              We try to keep the menu, packages, prices, opening hours and photographs up to date, but they can change
              without notice. Photographs are for illustration.
            </p>
            <p>The details that apply to your visit or event are the ones our team confirms with you.</p>
          </>
        ),
      },
      {
        id: "reservations",
        heading: "Reservations",
        body: (
          <p>
            A request sent through the website is pending until our team confirms it. The{" "}
            <Link to="/policies#reservation-policy" className={policyLink}>
              reservation policy
            </Link>{" "}
            explains how requests, confirmation, deposits, changes and cancellations work.
          </p>
        ),
      },
      {
        id: "use",
        heading: "Using the website",
        body: (
          <>
            <p>When you use the website, please:</p>
            <ul>
              <li>Give details that are true and that belong to you, or that you have permission to give</li>
              <li>Send only reservation requests you intend to keep</li>
              <li>Do not try to reach parts of the website meant for staff</li>
              <li>Do not use automated tools to send requests or to copy the website</li>
              <li>Do not do anything that could damage the website or stop others from using it</li>
            </ul>
            <p>We may decline or cancel requests that break these terms.</p>
          </>
        ),
      },
      {
        id: "content",
        heading: "Our content",
        body: (
          <p>
            The {BRAND.name} name and logo, and the text, design and photographs on this website, belong to us or to the
            people who allowed us to use them. Please ask before you copy or reuse them, other than sharing a link to the
            website.
          </p>
        ),
      },
      {
        id: "other-websites",
        heading: "Other websites",
        body: (
          <p>
            The website shows a map from Google Maps and links to other websites, such as our social media pages. We do
            not control those services, and their own terms apply when you use them.
          </p>
        ),
      },
      {
        id: "responsibility",
        heading: "Our responsibility",
        body: (
          <>
            <p>
              We work to keep the website available and correct, but we cannot promise that it will always be available
              or free of mistakes.
            </p>
            <p>
              As far as the law allows, we are not responsible for loss that results from the website being unavailable
              or from relying on information that our team has not confirmed with you. Nothing in these terms takes away
              rights that you have under Philippine law.
            </p>
          </>
        ),
      },
      {
        id: "changes",
        heading: "Changes and governing law",
        body: (
          <>
            <p>
              We may update these terms. The date at the top of this page shows when they last changed, and the updated
              terms apply from that date.
            </p>
            <p>These terms are governed by the laws of the Republic of the Philippines.</p>
          </>
        ),
      },
    ],
  };
}
