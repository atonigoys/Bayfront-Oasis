import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { addDays, type ISODate } from "@/lib/dates";
import { unwrap, unwrapRequired } from "@/lib/errors";
import { qk, queryClient } from "@/lib/query";
import { db } from "@/lib/db";
import { escapeFilter } from "@/lib/utils";
import { passwordRule } from "@/lib/passwords";
import type { AuditLog, Profile, UserRole } from "@/types/domain";

/** Reads and writes for the staff list. Accounts themselves are created by the staff-admin Edge Function. */

export async function fetchStaff(): Promise<Profile[]> {
  const rows = unwrap(
    await db.from("profiles").select("*").order("is_active", { ascending: false }).order("full_name"),
  ) as Profile[] | null;
  return rows ?? [];
}

export function useStaff() {
  return useQuery({ queryKey: qk.staff, queryFn: fetchStaff });
}

export interface RoleInfo {
  key: UserRole;
  name: string;
  description: string;
}

export function useRoles() {
  return useQuery({
    queryKey: [...qk.staff, "roles"],
    queryFn: async () => {
      const rows = unwrap(await db.from("roles").select("key, name, description").order("key")) as
        | RoleInfo[]
        | null;
      return rows ?? [];
    },
    staleTime: 60 * 60_000,
  });
}

export type ProfilePatch = Partial<Pick<Profile, "full_name" | "role" | "is_active">>;

/** Updates a profile. The database refuses changes that would leave no active administrator. */
export async function updateProfile(id: string, patch: ProfilePatch): Promise<Profile> {
  const row = unwrapRequired(
    await db.from("profiles").update(patch).eq("id", id).select("*").maybeSingle(),
    "staff member",
  ) as Profile;
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: qk.staff }),
    queryClient.invalidateQueries({ queryKey: qk.profile(id) }),
  ]);
  return row;
}

/** Refreshes the staff list after an account was created or changed elsewhere. */
export function invalidateStaff(): Promise<void> {
  return queryClient.invalidateQueries({ queryKey: qk.staff });
}

// ---------------------------------------------------------------------------
// Audit trail (administrators only; the database returns nothing to others)
// ---------------------------------------------------------------------------

export type AuditAction = AuditLog["action"];

export interface AuditFilters {
  /** Manila calendar dates, inclusive. */
  from: ISODate;
  to: ISODate;
  table: string | null;
  action: AuditAction | null;
  /** A staff member's id, or "system" for changes made by the website or by the server. */
  actor: string | null;
  search: string;
  /** Zero-based. */
  page: number;
  pageSize: number;
}

export interface AuditPage {
  rows: AuditLog[];
  total: number;
}

/** The start of a Manila calendar day as an instant the database can compare with. */
function manilaMidnight(date: ISODate): string {
  return `${date}T00:00:00+08:00`;
}

export async function fetchAuditLog(filters: AuditFilters): Promise<AuditPage> {
  const first = filters.page * filters.pageSize;
  let query = db
    .from("audit_logs")
    .select("*", { count: "exact" })
    .gte("occurred_at", manilaMidnight(filters.from))
    .lt("occurred_at", manilaMidnight(addDays(filters.to, 1)))
    .order("occurred_at", { ascending: false })
    .order("id", { ascending: false })
    .range(first, first + filters.pageSize - 1);
  if (filters.table) query = query.eq("table_name", filters.table);
  if (filters.action) query = query.eq("action", filters.action);
  if (filters.actor === "system") query = query.is("actor_id", null);
  else if (filters.actor) query = query.eq("actor_id", filters.actor);
  const term = escapeFilter(filters.search);
  if (term) query = query.ilike("record_label", `%${term}%`);

  const { data, count, error } = await query;
  if (error) throw error;
  return { rows: (data as AuditLog[] | null) ?? [], total: count ?? 0 };
}

export function useAuditLog(filters: AuditFilters) {
  return useQuery({
    queryKey: [...qk.audit, filters],
    queryFn: () => fetchAuditLog(filters),
    placeholderData: keepPreviousData,
  });
}

// ---------------------------------------------------------------------------
// Passwords
// ---------------------------------------------------------------------------

/** The password rule (10 to 72 characters, a letter and a number), as a message or null. */
export function passwordProblem(value: string): string | null {
  const result = passwordRule.safeParse(value);
  return result.success ? null : (result.error.issues[0]?.message ?? "Choose a different password.");
}

// Letters and digits that cannot be mistaken for one another when read aloud or copied by hand.
const LOWER = "abcdefghijkmnpqrstuvwxyz";
const UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const DIGITS = "23456789";

function randomIndex(max: number): number {
  // Rejection sampling keeps every character equally likely.
  const limit = Math.floor(0x1_0000_0000 / max) * max;
  const buffer = new Uint32Array(1);
  for (;;) {
    crypto.getRandomValues(buffer);
    if (buffer[0] < limit) return buffer[0] % max;
  }
}

/** A random 16-character password with lower case, upper case and digits, grouped for easier reading. */
export function generatePassword(): string {
  const all = LOWER + UPPER + DIGITS;
  const chars = [LOWER, UPPER, DIGITS].map((set) => set[randomIndex(set.length)]);
  while (chars.length < 16) chars.push(all[randomIndex(all.length)]);
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomIndex(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return [chars.slice(0, 4), chars.slice(4, 8), chars.slice(8, 12), chars.slice(12, 16)]
    .map((group) => group.join(""))
    .join("-");
}

/**
 * Checks the signed-in person's current password with the server, without
 * starting a new session. Resolves false when the password is wrong.
 */
export async function verifyOwnPassword(_email: string, password: string): Promise<boolean> {
  const { data, error } = await db.auth.verifyPassword(password);
  if (error) throw error;
  return data;
}

/** Copies text to the clipboard. Resolves false when the browser does not allow it. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
