import { Link } from "react-router";
import { actions } from "@/components/site/content";
import { type Policy, policyLink } from "@/components/site/PolicyDocument";

export function privacyPolicy(legalName: string): Policy {
  return {
    id: "privacy",
    heading: "Privacy policy",
    introduction: `${legalName}, located in Cataingan, Masbate, Philippines, respects your privacy and handles your personal information in accordance with the Data Privacy Act of 2012 (RA 10173).`,
    sections: [
      {
        id: "what-we-collect",
        heading: "1. Information We Collect",
        body: (
          <>
            <p>When you make a reservation, we collect the following information:</p>
            <ul>
              <li>Full name</li>
              <li>Contact number and email address</li>
              <li>Reservation date, time, and number of guests</li>
              <li>Selected event and package</li>
              <li>Additional requests or instructions</li>
              <li>Payment records and submitted payment receipts</li>
            </ul>
            <p>Our website does not process online payments or request card or banking credentials.</p>
            <p>You may browse our website without submitting personal information.</p>
          </>
        ),
      },
      {
        id: "how-we-use-it",
        heading: "2. How We Use Your Information",
        body: (
          <>
            <p>We use your information to:</p>
            <ul>
              <li>Process and confirm reservations</li>
              <li>Verify down payments and payment receipts</li>
              <li>Prepare for your visit or event</li>
              <li>Contact you about your reservation</li>
              <li>
                Allow you to{" "}
                <Link to={actions.status.to} className={policyLink}>
                  check your reservation status
                </Link>
              </li>
              <li>Maintain sales and accounting records</li>
            </ul>
            <p>We do not sell your information or use it for advertising.</p>
          </>
        ),
      },
      {
        id: "who-sees-it",
        heading: "3. Information Access and Sharing",
        body: (
          <>
            <p>
              Only authorized staff can access your reservation details and payment records. Changes to reservation
              records are logged.
            </p>
            <p>
              Our hosting providers store information on our behalf and may use servers outside the Philippines. Apart
              from our service providers, we share your information only when required by law.
            </p>
          </>
        ),
      },
      {
        id: "browser",
        heading: "4. Cookies and External Services",
        body: (
          <>
            <p>
              We do not use advertising or tracking cookies. Dismissed announcements are remembered only until you close
              your browser tab.
            </p>
            <p>
              Google Maps, Facebook, and other external platforms have their own privacy policies. Information and
              payment receipts submitted through Facebook are also subject to its privacy policy.
            </p>
          </>
        ),
      },
      {
        id: "how-long",
        heading: "5. Data Retention",
        body: (
          <>
            <p>
              We keep your information and payment records only as long as necessary for reservations, business records,
              and legal obligations.
            </p>
            <p>
              You may request deletion unless the information must be retained for legal or financial recordkeeping.
            </p>
          </>
        ),
      },
      {
        id: "your-rights",
        heading: "6. Your Rights",
        body: (
          <>
            <p>Under Philippine law, you have the right to:</p>
            <ul>
              <li>Know how your information is used</li>
              <li>Access and correct your personal information</li>
              <li>Object to its processing</li>
              <li>Request its deletion or restricted use</li>
              <li>File a complaint with the National Privacy Commission</li>
            </ul>
            <p>
              To exercise these rights, please contact us. We may request your reservation reference number to verify
              your identity.
            </p>
          </>
        ),
      },
    ],
  };
}
