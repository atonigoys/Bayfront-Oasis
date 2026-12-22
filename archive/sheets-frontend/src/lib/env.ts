/**
 * Where the backend lives, read from the Vite environment.
 *
 *   VITE_API_URL   the Apps Script web app address (ends in /exec)
 *
 * During development (npm run dev) the address may be left empty: the same
 * backend code then runs locally at /api against .data/db.json.
 */
const configured = ((import.meta.env.VITE_API_URL as string | undefined) ?? "").trim();
const apiUrl = configured || (import.meta.env.DEV ? "/api" : "");

export const env = {
  apiUrl,
  /** True when using the local development backend rather than Google Sheets. */
  isLocalBackend: apiUrl === "/api",
};

/** False when a production build was made without VITE_API_URL. */
export const isBackendConfigured = apiUrl === "/api" || /^https?:\/\//.test(apiUrl);
