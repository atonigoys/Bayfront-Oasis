import * as React from "react";
import { cn } from "@/lib/utils";
import { Label } from "./input";

export interface FieldControlProps {
  id: string;
  "aria-invalid": boolean | undefined;
  "aria-describedby": string | undefined;
}

interface FieldProps {
  label: React.ReactNode;
  /** Validation message. Shown in place of the hint. */
  error?: string | null;
  hint?: React.ReactNode;
  /** Marks the field as optional; required is the default and is not announced. */
  optional?: boolean;
  className?: string;
  /** Spread the supplied props on the control so the label, hint and error are wired up. */
  children: (props: FieldControlProps) => React.ReactNode;
}

/**
 * A labelled form control with a hint and an inline validation message.
 *
 *   <Field label="Amount" error={errors.amount?.message}>
 *     {(p) => <MoneyInput {...p} {...register("amount")} />}
 *   </Field>
 */
export function Field({ label, error, hint, optional, className, children }: FieldProps) {
  const id = React.useId();
  const messageId = `${id}-message`;
  const hasMessage = Boolean(error || hint);

  return (
    <div className={cn("space-y-1.5", className)}>
      <Label htmlFor={id}>
        {label}
        {optional ? <span className="ml-1.5 font-normal text-faint">optional</span> : null}
      </Label>
      {children({
        id,
        "aria-invalid": error ? true : undefined,
        "aria-describedby": hasMessage ? messageId : undefined,
      })}
      {error ? (
        <p id={messageId} role="alert" className="text-[13px] leading-snug text-danger">
          {error}
        </p>
      ) : hint ? (
        <p id={messageId} className="text-[13px] leading-snug text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

/** A group of related fields with a heading, used to break long forms into steps of thought. */
export function FormSection({
  title,
  description,
  children,
  className,
}: {
  title: string;
  description?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("space-y-4", className)}>
      <div>
        <h3 className="text-sm font-semibold text-charcoal">{title}</h3>
        {description ? <p className="mt-0.5 text-[13px] text-muted">{description}</p> : null}
      </div>
      {children}
    </section>
  );
}

/** Form-level error summary shown above the actions when a save is rejected. */
export function FormError({ message }: { message?: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-sm border border-danger/25 bg-danger-wash px-3 py-2 text-[13px] leading-snug text-danger">
      {message}
    </p>
  );
}
