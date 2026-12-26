/**
 * Turns whatever the backend throws into one sentence a person can act on.
 * Messages raised by our own database functions are already written for
 * people, so they pass through unchanged.
 */

interface BackendError {
  message?: string;
  code?: string;
  details?: string | null;
  hint?: string | null;
  status?: number;
  name?: string;
}

const codeMessages: Record<string, string> = {
  "23503": "This record is used by other records, so it cannot be removed. Remove or reassign those first.",
  "23505": "A record with the same details already exists.",
  "23502": "A required field is missing.",
  "42501": "You do not have permission to do this.",
  PGRST301: "Your session has expired. Sign in again.",
  PGRST116: "That record could not be found. It may have been removed.",
  "57014": "The request took too long. Try a shorter date range, or try again.",
};

/** The backend raises these codes with a ready-to-read message. */
const passThroughCodes = new Set([
  "22023",
  "22001",
  "22P02",
  "22007",
  "23502",
  "23503",
  "23514",
  "P0002",
  "P0001",
  "42501",
  "23505",
  "21000",
  "55000",
  "55P03",
  "PGRST301",
  "invalid_credentials",
  "invalid_current_password",
  "auth_error",
  "storage_error",
  "too_many_attempts",
  "account_inactive",
  "network",
  "not_configured",
  "bad_response",
  "404",
  "413",
  "415",
]);

export function getErrorMessage(error: unknown, fallback = "Something went wrong. Please try again."): string {
  if (!error) return fallback;
  if (typeof error === "string") return error;

  const e = error as BackendError;
  const message = (e.message ?? "").trim();

  if (/failed to fetch|networkerror|load failed|network request failed/i.test(message)) {
    return "Could not reach the server. Check your internet connection and try again.";
  }
  if (/invalid login credentials/i.test(message)) {
    return "The username or password is incorrect.";
  }
  if (/email not confirmed/i.test(message)) {
    return "This email address has not been confirmed yet.";
  }
  if (/jwt expired|invalid jwt|session.*(missing|expired)/i.test(message)) {
    return "Your session has expired. Sign in again.";
  }
  if (/row-level security|permission denied/i.test(message)) {
    return "You do not have permission to do this.";
  }

  if (e.code && passThroughCodes.has(e.code) && message && !/violates|duplicate key|null value/i.test(message)) {
    return message;
  }
  if (e.code && codeMessages[e.code]) {
    return codeMessages[e.code];
  }
  if (/violates foreign key constraint/i.test(message)) return codeMessages["23503"];
  if (/duplicate key value/i.test(message)) return codeMessages["23505"];
  if (/violates check constraint/i.test(message)) return "One of the values is not allowed. Check the form and try again.";

  return message || fallback;
}

/** Throws the error from a backend response, or returns its data. */
export function unwrap<T>(result: { data: T | null; error: unknown }): T {
  if (result.error) throw result.error;
  return result.data as T;
}

/** For queries that must return a row. */
export function unwrapRequired<T>(result: { data: T | null; error: unknown }, what = "record"): T {
  if (result.error) throw result.error;
  if (result.data === null || result.data === undefined) {
    throw new Error(`That ${what} could not be found. It may have been removed.`);
  }
  return result.data;
}
