import { db } from "@/lib/db";

/**
 * Calls one of the backend's account functions (backend/src/50_auth.js) and
 * returns its result. Errors carry the server's message, ready to show.
 */
export async function invokeFunction<T = unknown>(name: string, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.functions.invoke<T>(name, { body });
  if (error) throw error;
  return data as T;
}

export interface StaffAccountInput {
  email: string;
  full_name: string;
  role: "admin" | "staff";
  password: string;
}

/** Creates a sign-in and a staff profile. Administrators only (enforced by the server). */
export function createStaffAccount(input: StaffAccountInput): Promise<{ id: string }> {
  return invokeFunction<{ id: string }>("staff-admin", { action: "create", ...input });
}

/** Sets a new password for a staff member who cannot sign in. Administrators only. */
export function resetStaffPassword(userId: string, password: string): Promise<{ ok: true }> {
  return invokeFunction<{ ok: true }>("staff-admin", { action: "reset_password", user_id: userId, password });
}
