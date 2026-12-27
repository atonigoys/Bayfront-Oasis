import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { addDays, type DateRange, type ISODate } from "@/lib/dates";
import { db } from "@/lib/db";
import { unwrap } from "@/lib/errors";
import { qk, queryClient } from "@/lib/query";
import type { ClockAction, ClockStatus, Shift, StaffMember } from "./logic";

// ---------------------------------------------------------------------------
// The tablet. The database checks the PIN on every call and uses its own clock.
// ---------------------------------------------------------------------------

export interface BoardMember {
  id: string;
  name: string;
  job: string;
  has_pin: boolean;
  status: ClockStatus;
}

export type PinRefusal =
  | { ok: false; reason: "wrong_pin"; tries_left: number }
  | { ok: false; reason: "locked"; locked_seconds: number }
  | { ok: false; reason: "no_pin" };

export interface ClockCheck {
  ok: true;
  status: ClockStatus;
  clock_in: string | null;
  break_started: string | null;
  worked_minutes: number | null;
}

export interface ClockRecord {
  ok: true;
  action: ClockAction;
  at: string;
  worked_minutes: number;
}

const boardKey = [...qk.timeClock, "board"] as const;

export function useClockBoard(enabled: boolean) {
  return useQuery({
    queryKey: boardKey,
    queryFn: async () => {
      const data = unwrap(await db.rpc("time_clock_board")) as { now: string; staff: BoardMember[] };
      // How far this device's clock is from the database's, so the time on screen is the time recorded.
      return { staff: data.staff, offset: new Date(data.now).getTime() - Date.now() };
    },
    enabled,
    staleTime: 0,
    refetchInterval: 30_000,
  });
}

export const refreshBoard = () => queryClient.invalidateQueries({ queryKey: boardKey });

export async function checkPin(memberId: string, pin: string): Promise<ClockCheck | PinRefusal> {
  return unwrap(await db.rpc("time_clock_check", { p_staff_member_id: memberId, p_pin: pin })) as ClockCheck | PinRefusal;
}

export async function recordClock(memberId: string, pin: string, action: ClockAction): Promise<ClockRecord | PinRefusal> {
  return unwrap(await db.rpc("time_clock_record", { p_staff_member_id: memberId, p_pin: pin, p_action: action })) as ClockRecord | PinRefusal;
}

// ---------------------------------------------------------------------------
// Staff hours (administrators only; the database returns nothing to others)
// ---------------------------------------------------------------------------

const SHIFT_COLUMNS = "id, staff_member_id, clock_in, clock_out, approved_at, correction_reason, breaks:staff_shift_breaks(started_at, ended_at)";
const refetchInterval = 30_000;

export function useStaffMembers() {
  return useQuery({
    queryKey: [...qk.timeClock, "members"],
    queryFn: async () =>
      (unwrap(await db.from("staff_members").select("id, name, job, is_active, has_pin, sort_order").order("sort_order").order("name")) ?? []) as StaffMember[],
  });
}

export function useCutOffStart() {
  return useQuery({
    queryKey: [...qk.timeClock, "settings"],
    queryFn: async () => {
      const row = unwrap(await db.from("time_clock_settings").select("cut_off_start").eq("id", 1).maybeSingle()) as { cut_off_start: ISODate | null } | null;
      return row?.cut_off_start ?? null;
    },
  });
}

/** Shifts that started in the period, newest first. */
export function useShifts(period: DateRange) {
  return useQuery({
    queryKey: [...qk.timeClock, "shifts", period.from, period.to],
    queryFn: async () =>
      (unwrap(
        await db
          .from("staff_shifts")
          .select(SHIFT_COLUMNS)
          .gte("clock_in", `${period.from}T00:00:00+08:00`)
          .lt("clock_in", `${addDays(period.to, 1)}T00:00:00+08:00`)
          .order("clock_in", { ascending: false }),
      ) ?? []) as Shift[],
    placeholderData: keepPreviousData,
    refetchInterval,
  });
}

/** Every shift without a clock-out, whatever its date: who is here now, and who forgot. */
export function useOpenShifts() {
  return useQuery({
    queryKey: [...qk.timeClock, "open"],
    queryFn: async () => (unwrap(await db.from("staff_shifts").select(SHIFT_COLUMNS).is("clock_out", null).order("clock_in", { ascending: false })) ?? []) as Shift[],
    refetchInterval,
  });
}

async function change(name: string, args: Record<string, unknown>): Promise<unknown> {
  const { data, error } = await db.rpc(name, args);
  if (error) throw error;
  await Promise.all([queryClient.invalidateQueries({ queryKey: qk.timeClock }), queryClient.invalidateQueries({ queryKey: qk.audit })]);
  return data;
}

export interface StaffMemberInput {
  id: string | null;
  name: string;
  job: string;
  is_active: boolean;
  /** Empty keeps the current PIN. */
  pin: string;
}

export const saveStaffMembers = (members: StaffMemberInput[]) => change("save_staff_members", { p_members: members });
export const approveShifts = (ids: string[]) => change("approve_shifts", { p_shift_ids: ids }) as Promise<number>;
export const deleteShift = (id: string, reason: string) => change("delete_shift", { p_shift_id: id, p_reason: reason });
export const setCutOffStart = (date: ISODate | null) => change("set_cut_off_start", { p_date: date });
export const saveShift = (input: { id: string | null; memberId: string; clockIn: string; clockOut: string; reason: string }) =>
  change("save_shift", { p_shift_id: input.id, p_staff_member_id: input.memberId, p_clock_in: input.clockIn, p_clock_out: input.clockOut, p_reason: input.reason });
