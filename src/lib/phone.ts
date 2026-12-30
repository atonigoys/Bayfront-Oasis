/**
 * The number to put in a `tel:` link for a phone number as someone typed it.
 *
 * A Philippine mobile number written in local format must never dial another country:
 * "0917 123 4567" and "+917 123 4567" (a plus where the zero should be) both become
 * +639171234567. Anything else is passed through with its spaces and punctuation removed.
 * Returns null when there are too few digits to be a phone number.
 */
/**
 * The phone number as visitors read it. A Philippine mobile number is always shown as
 * +63 9XX XXX XXXX, however it was typed, so a number saved with a plus where the zero
 * should be ("+975 6 271 600") no longer reads as another country's. Any other number
 * is shown exactly as typed.
 */
export function displayNumber(phone: string | null | undefined): string | null {
  const typed = (phone ?? "").trim();
  if (typed === "") return null;
  const dialable = dialNumber(typed);
  const mobile = dialable ? /^\+?63(9\d{9})$/.exec(dialable) : null;
  if (!mobile) return typed;
  const digits = mobile[1];
  return `+63 ${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6)}`;
}

export function dialNumber(phone: string | null | undefined): string | null {
  const dialable = (phone ?? "").replace(/[^\d+]/g, "").replace(/(?!^)\+/g, "");
  if (/^09\d{9}$/.test(dialable)) return `+63${dialable.slice(1)}`;
  if (/^\+9\d{9}$/.test(dialable)) return `+63${dialable.slice(1)}`;
  if (/^639\d{9}$/.test(dialable)) return `+${dialable}`;
  return dialable.replace(/\D/g, "").length >= 7 ? dialable : null;
}
