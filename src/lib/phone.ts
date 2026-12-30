/**
 * The number to put in a `tel:` link for a phone number as someone typed it.
 *
 * A Philippine mobile number written in local format must never dial another country:
 * "0917 123 4567" and "+917 123 4567" (a plus where the zero should be) both become
 * +639171234567. Anything else is passed through with its spaces and punctuation removed.
 * Returns null when there are too few digits to be a phone number.
 */
export function dialNumber(phone: string | null | undefined): string | null {
  const dialable = (phone ?? "").replace(/[^\d+]/g, "").replace(/(?!^)\+/g, "");
  if (/^09\d{9}$/.test(dialable)) return `+63${dialable.slice(1)}`;
  if (/^\+9\d{9}$/.test(dialable)) return `+63${dialable.slice(1)}`;
  return dialable.replace(/\D/g, "").length >= 7 ? dialable : null;
}
