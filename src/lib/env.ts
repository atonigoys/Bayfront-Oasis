/**
 * Where the backend lives, read from the Vite environment.
 *
 *   VITE_NEON_URL           the Neon database URL for the branch, without
 *                           credentials: https://ep-….aws.neon.tech/neondb
 *                           Neon Auth and the Data API addresses are derived from it.
 *   VITE_NEON_FUNCTION_URL  the "bayfront" Neon Function (stored files):
 *                           https://<branch-id>-bayfront.compute.….aws.neon.tech
 */
const neonUrl = ((import.meta.env.VITE_NEON_URL as string | undefined) ?? "").trim().replace(/\/+$/, "");
const functionUrl = ((import.meta.env.VITE_NEON_FUNCTION_URL as string | undefined) ?? "").trim().replace(/\/+$/, "");

export const env = {
  neonUrl,
  functionUrl,
};

/** False when the site was built without VITE_NEON_URL. */
export const isBackendConfigured = /^https:\/\/[^/]+\.[^/]+\.[^/]+\/[^/?#]+$/.test(neonUrl);
