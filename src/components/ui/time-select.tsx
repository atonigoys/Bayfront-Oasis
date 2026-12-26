import * as React from "react";
import { formatTime, timeChoices } from "@/lib/dates";
import { Select } from "./input";

interface TimeSelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  /** HH:MM, or "" for none. */
  value: string;
  /** Offer only times later than this (HH:MM). */
  after?: string;
  placeholder?: string;
}

/** A time of day in half-hour steps. */
export const TimeSelect = React.forwardRef<HTMLSelectElement, TimeSelectProps>(
  ({ value, after, placeholder = "Choose a time", ...props }, ref) => (
    <Select ref={ref} value={value} {...props}>
      <option value="">{placeholder}</option>
      {timeChoices(value, after).map((time) => (
        <option key={time} value={time}>
          {formatTime(time)}
        </option>
      ))}
    </Select>
  ),
);
TimeSelect.displayName = "TimeSelect";
