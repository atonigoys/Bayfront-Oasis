import { Link } from "react-router";
import { actions } from "@/components/site/content";
import { type Policy, policyLink } from "@/components/site/PolicyDocument";
import { BRAND } from "@/lib/constants";

export function privacyPolicy(legalName: string): Policy {
  return {
    id: "privacy",
    heading: "Privacy policy",
    introduction:
      "What personal information this website collects when you send a reservation request, how it is used, and the choices you have.",
    sections: [
      {
        id: "who-we-are",
        heading: "Who we are",
        body: (
          <>
            <p>
              This website is run by {legalName} in Cataingan, Masbate, Philippines. In this policy, "we" and "our team"
              mean {BRAND.name}.
            </p>
            <p>We handle personal information in line with the Data Privacy Act of 2012 (Republic Act No. 10173).</p>
          </>
        ),
      },
      {
        id: "what-we-collect",
        heading: "What we collect",
        body: (
          <>
            <p>We collect only what you give us when you send a reservation request:</p>
            <ul>
              <li>Your full name</li>
              <li>Your contact number and email address</li>
              <li>The date, time, number of guests, and the event and package you chose</li>
              <li>Anything you write under additional requests</li>
            </ul>
            <p>
              If your reservation goes ahead, we also keep a record of its agreed total and of the payments we receive
              for it. The website does not take payments, so it never asks for card or bank details.
            </p>
            <p>You can read the rest of the website without giving any personal information.</p>
          </>
        ),
      },
      {
        id: "how-we-use-it",
        heading: "How we use it",
        body: (
          <>
            <ul>
              <li>To review, confirm and prepare for your reservation</li>
              <li>To contact you about it</li>
              <li>
                To let you{" "}
                <Link to={actions.status.to} className={policyLink}>
                  check your reservation
                </Link>{" "}
                with your reference and your email or phone number
              </li>
              <li>To keep our sales and accounting records</li>
            </ul>
            <p>We do not sell your information, and we do not use it for advertising.</p>
          </>
        ),
      },
      {
        id: "who-sees-it",
        heading: "Who can see it",
        body: (
          <>
            <p>
              Your details are seen by {BRAND.name} staff who are signed in to our reservation system. Changes to records
              are logged.
            </p>
            <p>
              The website and its database are run for us by hosting companies. They store the information on our behalf
              and may keep it on servers outside the Philippines.
            </p>
            <p>We share your information with others only when the law requires it.</p>
          </>
        ),
      },
      {
        id: "browser",
        heading: "Cookies and other websites",
        body: (
          <>
            <p>
              This website does not use advertising or tracking cookies. If you close an announcement at the top of the
              page, your browser remembers that until you close the tab.
            </p>
            <p>
              The map on our pages is provided by Google Maps, and we link to other websites such as our social media
              pages. Those services have their own privacy policies.
            </p>
          </>
        ),
      },
      {
        id: "how-long",
        heading: "How long we keep it",
        body: (
          <p>
            We keep reservation details for as long as they are needed for the reservation and for our business and
            accounting records. You can ask us to delete your details, and we will do so unless we need to keep them by
            law or as part of a financial record.
          </p>
        ),
      },
      {
        id: "your-rights",
        heading: "Your rights",
        body: (
          <>
            <p>Under the Data Privacy Act you have the right to:</p>
            <ul>
              <li>Be told how your information is used</li>
              <li>Ask for a copy of the information we hold about you</li>
              <li>Have wrong or outdated information corrected</li>
              <li>Object to how we use your information</li>
              <li>Ask us to delete or stop using your information</li>
              <li>Complain to the National Privacy Commission</li>
            </ul>
            <p>
              To use any of these rights, contact us. We may ask for your reservation reference to confirm who you are.
            </p>
          </>
        ),
      },
    ],
  };
}
