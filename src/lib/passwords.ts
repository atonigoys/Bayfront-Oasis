import { z } from "zod";

/**
 * The password rule for every account, matching the backend's check
 * (backend/src/50_auth.js): 10 to 72 characters, with a letter and a number.
 */
export const passwordRule = z
  .string()
  .min(10, "Use at least 10 characters.")
  .max(72, "Use at most 72 characters.")
  .refine((v) => /[a-zA-Z]/.test(v) && /\d/.test(v), "Include at least one letter and one number.");

/** The rule in words, for form hints. */
export const PASSWORD_HINT = "At least 10 characters, with a letter and a number.";
