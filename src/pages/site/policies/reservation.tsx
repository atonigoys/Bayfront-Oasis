import { Link } from "react-router";
import { actions } from "@/components/site/content";
import { type Policy, policyLink } from "@/components/site/PolicyDocument";
import { DOWN_PAYMENT_PESOS, EXCLUSIVE_EVENT_GUESTS, FACEBOOK_PAGE, RESERVATION_HOURS } from "@/lib/constants";
import { formatTime } from "@/lib/dates";

/** The down payment as guests read it: ₱500. */
export const downPayment = `₱${DOWN_PAYMENT_PESOS.toLocaleString("en-PH")}`;

export const reservationPolicy: Policy = {
  id: "reservation-policy",
  heading: "Reservation policy",
  introduction:
    "How reservations for tables and events work at Bayfront Oasis, from sending a request to the day of your visit.",
  sections: [
    {
      id: "requests",
      heading: "1. Making a Reservation",
      body: (
        <>
          <p>
            You may request a table or event through our{" "}
            <Link to="/reserve" className={policyLink}>
              online reservation page
            </Link>
            . Please provide your full name, contact number, email address, preferred date and time, and number of
            guests.
          </p>
          <ul>
            <li>
              Reservations are available daily from {formatTime(RESERVATION_HOURS.first)} to{" "}
              {formatTime(RESERVATION_HOURS.last)}, in 30-minute intervals (Philippine time).
            </li>
            <li>Please provide accurate contact information so we can reach you.</li>
          </ul>
        </>
      ),
    },
    {
      id: "confirmation",
      heading: "2. Reservation Confirmation",
      body: (
        <>
          <p>
            All reservation requests remain <strong className="font-semibold">pending</strong> until confirmed by our
            team. Submitting a request does not guarantee availability.
          </p>
          <p>
            You will receive a unique reservation reference number upon submission. Please keep this number and use it
            together with your email address or contact number to{" "}
            <Link to={actions.status.to} className={policyLink}>
              check your reservation status
            </Link>
            .
          </p>
          <p>If we cannot accommodate your request, its status will be marked as cancelled.</p>
        </>
      ),
    },
    {
      id: "events",
      heading: "3. Events and Group Reservations",
      body: (
        <>
          <p>
            Events with {EXCLUSIVE_EVENT_GUESTS} or more guests receive exclusive use of the venue for the reserved date.
            Smaller groups will be assigned tables while the venue remains open to other guests.
          </p>
          <p>
            If your guest count falls outside a package's stated range, you may still submit a request for our team to
            review.
          </p>
        </>
      ),
    },
    {
      id: "prices",
      heading: "4. Pricing and Down Payment",
      body: (
        <>
          <p>
            A {downPayment} down payment is required to secure your reservation. This amount will be deducted from your
            total reservation cost.
          </p>
          <p>Our team will provide payment instructions. Payments are not processed through this website.</p>
          <p>After making your payment, please:</p>
          <ul>
            <li>Save your payment receipt as proof of payment.</li>
            <li>
              Send a copy of your receipt along with your reservation reference number to our{" "}
              <a href={FACEBOOK_PAGE} target="_blank" rel="noopener noreferrer" className={policyLink}>
                official Facebook page
              </a>
              , or present your reservation reference number to our staff at the venue.
            </li>
          </ul>
          <p>Your reservation remains pending until confirmed by our team.</p>
          <p>
            Your total amount, down payment, payments received, and remaining balance will be available when you check
            your reservation status.
          </p>
        </>
      ),
    },
    {
      id: "changes",
      heading: "5. Changes and Cancellations",
      body: (
        <>
          <p>
            Please contact us as early as possible to change or cancel your reservation. Have your reservation reference
            number ready.
          </p>
          <p>
            Changes are subject to availability. Down payment refunds, transfers, or forfeitures follow the terms agreed
            upon during confirmation.
          </p>
        </>
      ),
    },
  ],
};
