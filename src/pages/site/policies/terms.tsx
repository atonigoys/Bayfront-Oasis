import { Link } from "react-router";
import { type Policy, policyLink } from "@/components/site/PolicyDocument";
import { BRAND } from "@/lib/constants";
import { downPayment } from "./reservation";

export function termsOfUse(): Policy {
  return {
    id: "terms",
    heading: "Terms of use",
    introduction: `By using the ${BRAND.name} website, you agree to these Terms of Use, our Reservation Policy, and our Privacy Policy.`,
    sections: [
      {
        id: "information",
        heading: "1. Website Information",
        body: (
          <>
            <p>
              We maintain accurate and up-to-date information about our menus, prices, packages, and operating hours.
              Updates will be reflected on our website.
            </p>
            <p>Photos are for illustrative purposes only.</p>
          </>
        ),
      },
      {
        id: "reservations",
        heading: "2. Reservations and Payments",
        body: (
          <>
            <p>All reservation requests are subject to availability and confirmation by our team.</p>
            <p>
              A {downPayment} down payment is required to secure your reservation and will be deducted from your total
              reservation cost. Please keep your payment receipt and reservation reference number for verification.
            </p>
            <p>Payments are arranged directly with {BRAND.name} and are not processed through this website.</p>
            <p>
              Please refer to our{" "}
              <Link to="/policies#reservation-policy" className={policyLink}>
                Reservation Policy
              </Link>{" "}
              for complete payment instructions, changes, and cancellations.
            </p>
          </>
        ),
      },
      {
        id: "use",
        heading: "3. Acceptable Use",
        body: (
          <>
            <p>When using our website, you agree to:</p>
            <ul>
              <li>Provide accurate information that you are authorized to share.</li>
              <li>Submit genuine reservation requests.</li>
              <li>Provide authentic payment receipts and accurate payment information.</li>
              <li>Avoid accessing restricted or staff-only areas.</li>
              <li>Avoid using automated tools to submit requests or copy content.</li>
              <li>Avoid activities that may damage or disrupt the website.</li>
            </ul>
            <p>We may decline or cancel reservations that violate these terms.</p>
          </>
        ),
      },
      {
        id: "content",
        heading: "4. Intellectual Property",
        body: (
          <>
            <p>
              Our name, logo, website design, text, and photographs belong to {BRAND.name} or their respective owners.
            </p>
            <p>
              You may share links to our website. Please obtain permission before copying or reusing our content, except
              where allowed by law.
            </p>
          </>
        ),
      },
      {
        id: "other-websites",
        heading: "5. External Links",
        body: (
          <p>
            Our website includes Google Maps and links to third-party platforms, including Facebook. These services are
            outside our control and have their own terms and{" "}
            <Link to="/policies#privacy" className={policyLink}>
              privacy
            </Link>{" "}
            policies.
          </p>
        ),
      },
      {
        id: "responsibility",
        heading: "6. Limitation of Liability",
        body: (
          <>
            <p>We cannot guarantee that our website will always be available or error-free.</p>
            <p>
              To the extent permitted by law, we are not responsible for losses resulting from website downtime or
              technical interruptions. Your rights under Philippine law remain protected.
            </p>
          </>
        ),
      },
      {
        id: "changes",
        heading: "7. Updates and Governing Law",
        body: (
          <>
            <p>
              We may update these terms from time to time. Changes take effect on the date displayed at the top of this
              page.
            </p>
            <p>These terms are governed by the laws of the Republic of the Philippines.</p>
          </>
        ),
      },
    ],
  };
}
