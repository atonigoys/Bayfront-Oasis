import { hashPassword } from "@better-auth/utils/password";
import { db } from "@/lib/db";
import { passwordRule } from "@/lib/passwords";

/**
 * Staff sign-ins live in Neon Auth. Administrators create them and reset their
 * passwords through database functions (neon/migrations/…_staff_accounts.sql),
 * which check that the caller is an administrator. The password is hashed here,
 * in Better Auth's own format, so the plain password never leaves this browser.
 */

export interface StaffAccountInput {
  email: string;
  full_name: string;
  /** "time_clock" is the shared tablet, which can only clock people in and out. */
  role: "admin" | "staff" | "time_clock";
  password: string;
}

function checkedPassword(password: string): string {
  const result = passwordRule.safeParse(password);
  if (!result.success) throw new Error(result.error.issues[0]?.message ?? "Choose a different password.");
  return password;
}

/** Creates a sign-in and a staff profile. Administrators only (enforced by the database). */
export async function createStaffAccount(input: StaffAccountInput): Promise<{ id: string }> {
  const hash = await hashPassword(checkedPassword(input.password));
  const account = { p_email: input.email, p_full_name: input.full_name, p_password_hash: hash };
  const { data, error } =
    input.role === "time_clock"
      ? await db.rpc("admin_create_time_clock_account", account)
      : await db.rpc("admin_create_staff_account", { ...account, p_role: input.role });
  if (error?.code === "23505") throw new Error("That username is already taken. Choose another one.");
  if (error) throw error;
  return { id: data as string };
}

/** Sets a new password for a staff member who cannot sign in, and signs them out everywhere. Administrators only. */
export async function resetStaffPassword(userId: string, password: string): Promise<{ ok: true }> {
  const hash = await hashPassword(checkedPassword(password));
  const { error } = await db.rpc("admin_set_staff_password", { p_user_id: userId, p_password_hash: hash });
  if (error) throw error;
  return { ok: true };
}
