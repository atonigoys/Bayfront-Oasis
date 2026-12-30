import { Link } from "react-router";
import { actions } from "@/components/site/content";
import { type Policy, policyLink } from "@/components/site/PolicyDocument";
import { MAX_DAYS_AHEAD } from "@/features/reservations-public/api";
import { EXCLUSIVE_EVENT_GUESTS, RESERVATION_HOURS } from "@/lib/constants";
import { formatTime } from "@/lib/dates";

export const reservationPolicy: Policy = {
  id: "reservation-policy",
  heading: "Reservation policy",
  introduction:
    "How reservations for tables and events work at Bayfront Oasis, from sending a request to the day of your visit.",
  sections: [
    {
      id: "requests",
      heading: "Sending a request",
      body: (
        <>
          <p>
            You can ask for a table or an event date on the{" "}
            <Link to="/reserve" className={policyLink}>
              reservation page
            </Link>
            . We ask for your name, contact number, email, the date and time you prefer, and the number of guests.
          </p>
          <ul>
            <li>
              Reservation times are from {formatTime(RESERVATION_HOURS.first)} to {formatTime(RESERVATION_HOURS.last)}{" "}
              every day, in 30-minute steps, Philippine time.
            </li>
            <li>You can ask for a date up to {Math.round(MAX_DAYS_AHEAD / 365)} years ahead.</li>
            <li>Please give details that are correct, so our team can reach you.</li>
          </ul>
        </>
      ),
    },
    {
      id: "confirmation",
      heading: "Pending and confirmed reservations",
      body: (
        <>
          <p>
            Sending a request does not reserve the date yet. Every request is{" "}
            <strong className="font-semibold">pending</strong> until the Bayfront Oasis team confirms it. Our team may
            contact you to go through the details first.
          </p>
          <p>
            You get a reference number as soon as you send the request. Keep it. With the email or phone number you gave,
            it lets you{" "}
            <Link to={actions.status.to} className={policyLink}>
              check your reservation
            </Link>{" "}
            at any time.
          </p>
          <p>
            We may be unable to accept a request, for example when the date or time is already taken. If so, your
            reservation will show as cancelled.
          </p>
        </>
      ),
    },
    {
      id: "events",
      heading: "Events and large groups",
      body: (
        <>
          <p>
            An event with {EXCLUSIVE_EVENT_GUESTS} or more guests takes the whole venue for that date. Smaller groups are
            given tables, and the venue stays open to other guests.
          </p>
          <p>
            Each event and package is listed for a range of guests. If your number is outside that range you can still
            send the request, and our team will advise you.
          </p>
        </>
      ),
    },
    {
      id: "prices",
      heading: "Prices, deposits and payment",
      body: (
        <>
          <p>
            Prices shown on the website are a guide. The total for your reservation is the amount you agree with our
            team.
          </p>
          <p>
            If a deposit is needed, our team will tell you the amount and how to pay it. The website does not take
            payments.
          </p>
          <p>
            Once these are set, your agreed total, the deposit required, what you have paid and your balance are shown
            when you check your reservation.
          </p>
        </>
      ),
    },
    {
      id: "changes",
      heading: "Changes and cancellations",
      body: (
        <>
          <p>
            To change the date, time or number of guests, or to cancel, contact our team as early as you can and give
            your reference number. A change depends on what is still available.
          </p>
          <p>
            What happens to a deposit when a reservation is changed or cancelled follows the terms you agreed with our
            team when the reservation was confirmed.
          </p>
        </>
      ),
    },
  ],
};
