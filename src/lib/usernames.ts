/**
 * People sign in with a username. Neon Auth only knows email addresses, so a
 * username is stored there as "<username>@bayfront-oasis.local". That address
 * is an internal identifier: it receives no mail and is never shown.
 *
 * Accounts made before usernames existed keep their real email address and can
 * still sign in by typing it.
 */
const INTERNAL_DOMAIN = "@bayfront-oasis.local";

/** The rule in words, for form hints. */
export const USERNAME_HINT = "3 to 30 characters: letters, numbers, dots, dashes or underscores. No spaces.";

export function normalizeUsername(value: string): string {
  return value.trim().toLowerCase();
}

/** What is wrong with a new username, or null when it can be used. */
export function usernameProblem(value: string): string | null {
  const name = normalizeUsername(value);
  if (!name) return "Enter a username.";
  if (name.includes("@")) return "Use a username, not an email address.";
  if (name.length < 3 || name.length > 30) return "Use 3 to 30 characters.";
  if (!/^[a-z0-9._-]+$/.test(name)) return "Use only letters, numbers, dots, dashes or underscores.";
  if (!/^[a-z0-9].*[a-z0-9]$/.test(name)) return "Start and end with a letter or number.";
  if (name.includes("..")) return "Do not use two dots in a row.";
  return null;
}

/** The identifier Neon Auth stores. Anything containing "@" is an older email sign-in and is kept. */
export function toSignInId(value: string): string {
  const name = normalizeUsername(value);
  return name.includes("@") ? name : `${name}${INTERNAL_DOMAIN}`;
}

/** What to show for an account: its username, or the email address of an older account. */
export function displayUsername(signInId: string | null | undefined): string {
  const id = signInId ?? "";
  return id.toLowerCase().endsWith(INTERNAL_DOMAIN) ? id.slice(0, -INTERNAL_DOMAIN.length) : id;
}
