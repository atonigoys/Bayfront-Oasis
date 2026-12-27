import { CalendarClock, Check, ChevronLeft, ChevronRight, CircleAlert, Pencil, Plus, UsersRound } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/admin/PageHeader";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { ConfirmDialog, Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader } from "@/components/ui/dialog";
import { Badge, Card, CardHeader, EmptyState, ErrorState, Table, TableSkeleton, TD, TFoot, TH, THead, TR } from "@/components/ui/display";
import { Field, FormError } from "@/components/ui/field";
import { Checkbox, Input, Select, Textarea } from "@/components/ui/input";
import {
  approveShifts,
  deleteShift,
  saveShift,
  saveStaffMembers,
  setCutOffStart,
  type StaffMemberInput,
  useCutOffStart,
  useOpenShifts,
  useShifts,
  useStaffMembers,
} from "@/features/time-clock/api";
import {
  breakMinutes,
  CUT_OFF_DAYS,
  cutOffFor,
  formatMinutes,
  type Shift,
  shiftInstants,
  shiftStatus,
  type StaffMember,
  summarizeHours,
  workedMinutes,
} from "@/features/time-clock/logic";
import { addDays, formatDate, formatDateRange, formatTime, instantToISODate, type ISODate, nowTimeInManila, todayInManila } from "@/lib/dates";
import { getErrorMessage } from "@/lib/errors";
import { cn, plural } from "@/lib/utils";

const timeOf = (instant: string) => formatTime(nowTimeInManila(new Date(instant)));

function useMinuteNow(): Date {
  const [now, setNow] = React.useState(() => new Date());
  React.useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 15_000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

export default function StaffHoursPage() {
  const now = useMinuteNow();
  const today = todayInManila(now);
  const members = useStaffMembers();
  const cutOff = useCutOffStart();
  const open = useOpenShifts();
  const [offset, setOffset] = React.useState(0);
  const [person, setPerson] = React.useState("all");
  const [editing, setEditing] = React.useState<{ shift: Shift | null } | null>(null);
  const [editingStaff, setEditingStaff] = React.useState(false);
  const [settingCutOff, setSettingCutOff] = React.useState(false);
  const [approving, setApproving] = React.useState<string | null>(null);

  const start = cutOff.data ?? null;
  // Until the cut-offs begin, pages of 14 days ending today stand in for them.
  const period = cutOffFor(today, start ?? addDays(today, 1 - CUT_OFF_DAYS), offset);
  const shifts = useShifts(period);

  const staff = members.data ?? [];
  const all = shifts.data ?? [];
  const nameOf = (id: string) => staff.find((m) => m.id === id)?.name ?? "Unknown";
  const rows = all.filter((s) => person === "all" || s.staff_member_id === person);
  const summary = summarizeHours(staff, all, now);
  const sum = (key: "approved" | "waiting") => summary.reduce((total, row) => total + row[key], 0);
  const openStatuses = (open.data ?? []).map((s) => shiftStatus(s, now));
  const count = (status: string) => openStatuses.filter((s) => s === status).length;
  const missedElsewhere = (open.data ?? []).filter((s) => shiftStatus(s, now) === "missed" && !all.some((a) => a.id === s.id)).length;
  const waiting = rows.filter((s) => s.clock_out && !s.approved_at);
  const beforeStart = start !== null && period.to < start;

  async function approve(key: string, ids: string[]) {
    setApproving(key);
    try {
      const done = await approveShifts(ids);
      toast.success(`${plural(done, "shift")} approved.`);
    } catch (e) {
      toast.error(getErrorMessage(e));
    } finally {
      setApproving(null);
    }
  }

  const failed = members.error ?? cutOff.error ?? shifts.error ?? open.error;
  const loading = members.isPending || cutOff.isPending || shifts.isPending || open.isPending;

  return (
    <>
      <PageHeader
        title="Staff hours"
        description="Hours appear here as soon as staff clock in on the tablet. Approve finished shifts at the end of each cut-off."
        actions={
          <>
            <Button variant="outline" onClick={() => setEditingStaff(true)} disabled={!members.data}>
              <UsersRound aria-hidden />
              Staff and PINs
            </Button>
            <Button onClick={() => setEditing({ shift: null })} disabled={!members.data}>
              <Plus aria-hidden />
              Add a missing shift
            </Button>
          </>
        }
      />

      {failed && !(members.data && shifts.data && open.data) ? (
        <Card>
          <ErrorState
            title="Staff hours could not be loaded"
            error={failed}
            onRetry={() => void Promise.all([members.refetch(), cutOff.refetch(), shifts.refetch(), open.refetch()])}
          />
        </Card>
      ) : loading ? (
        <Card>
          <TableSkeleton rows={6} columns={5} />
        </Card>
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
            <div className="flex items-center gap-2" role="group" aria-label="Period">
              <Button variant="outline" size="icon" aria-label="Previous 2 weeks" onClick={() => setOffset((o) => o - 1)}>
                <ChevronLeft aria-hidden />
              </Button>
              <div className="min-w-48 text-center" aria-live="polite">
                <p className="text-xs text-muted">
                  {start === null ? (offset === 0 ? "Last 2 weeks" : "Earlier 2 weeks") : beforeStart ? "Before the first cut-off" : offset === 0 ? "Current cut-off" : offset === -1 ? "Previous cut-off" : "Earlier cut-off"}
                </p>
                <p className="tnum text-[15px] font-semibold text-charcoal">{formatDateRange(period.from, period.to)}</p>
              </div>
              <Button variant="outline" size="icon" aria-label="Next 2 weeks" disabled={offset === 0} onClick={() => setOffset((o) => o + 1)}>
                <ChevronRight aria-hidden />
              </Button>
            </div>
            <Button variant="ghost" onClick={() => setSettingCutOff(true)}>
              <CalendarClock aria-hidden />
              {start === null ? "Start the 2-week cut-offs" : start > today ? `First cut-off starts ${formatDate(start)}` : "Change cut-off start"}
            </Button>
          </div>

          <dl className="grid grid-cols-2 gap-x-6 gap-y-5 border-y border-line-strong py-5 md:grid-cols-4">
            <Figure label="Working now" value={count("working")} />
            <Figure label="On break now" value={count("break")} />
            <Figure label="Shifts waiting for approval" value={all.filter((s) => s.clock_out && !s.approved_at).length} />
            <Figure label="Missed clock-outs" value={count("missed")} alert={count("missed") > 0} note={missedElsewhere > 0 ? `${missedElsewhere} in another period` : undefined} />
          </dl>

          <Card>
            <CardHeader className="pb-3" title="Hours per person" description="Finished shifts in this period, without breaks." />
            {summary.length === 0 ? (
              <EmptyState title="No staff yet" description="Add the people who clock in under Staff and PINs." />
            ) : (
              <Table>
                <THead>
                  <tr>
                    <TH>Staff</TH>
                    <TH numeric>Days worked</TH>
                    <TH numeric>Approved</TH>
                    <TH numeric>Waiting</TH>
                    <TH numeric>Total hours</TH>
                  </tr>
                </THead>
                <tbody>
                  {summary.map((row) => (
                    <TR key={row.member.id}>
                      <TD>
                        <span className="whitespace-nowrap font-medium">{row.member.name}</span>
                        {row.missed ? <span className="block text-xs font-medium text-danger">{plural(row.missed, "missed clock-out")}</span> : null}
                      </TD>
                      <TD numeric>{row.days}</TD>
                      <TD numeric>{formatMinutes(row.approved)}</TD>
                      <TD numeric>{formatMinutes(row.waiting)}</TD>
                      <TD numeric className="font-semibold">
                        {formatMinutes(row.approved + row.waiting)}
                      </TD>
                    </TR>
                  ))}
                </tbody>
                <TFoot>
                  <tr>
                    <TD colSpan={2}>All staff</TD>
                    <TD numeric>{formatMinutes(sum("approved"))}</TD>
                    <TD numeric>{formatMinutes(sum("waiting"))}</TD>
                    <TD numeric>{formatMinutes(sum("approved") + sum("waiting"))}</TD>
                  </tr>
                </TFoot>
              </Table>
            )}
          </Card>

          <Card>
            <CardHeader
              className="pb-3"
              title="Shifts"
              action={
                <>
                  <Select aria-label="Show shifts for" value={person} onChange={(e) => setPerson(e.target.value)}>
                    <option value="all">All staff</option>
                    {staff.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </Select>
                  {waiting.length > 0 ? (
                    <Button loading={approving === "all"} disabled={approving !== null} onClick={() => void approve("all", waiting.map((s) => s.id))}>
                      Approve all {waiting.length}
                    </Button>
                  ) : null}
                </>
              }
            />
            {rows.length === 0 ? (
              <EmptyState title="No shifts in this period" description="Shifts appear here when staff clock in on the tablet." />
            ) : (
              <Table>
                <THead>
                  <tr>
                    <TH>Date</TH>
                    <TH>Staff</TH>
                    <TH>Clock in</TH>
                    <TH>Clock out</TH>
                    <TH numeric>Breaks</TH>
                    <TH numeric>Hours worked</TH>
                    <TH>Status</TH>
                    <TH>
                      <span className="sr-only">Actions</span>
                    </TH>
                  </tr>
                </THead>
                <tbody>
                  {rows.map((shift) => {
                    const worked = workedMinutes(shift, now);
                    const name = nameOf(shift.staff_member_id);
                    const date = formatDate(instantToISODate(shift.clock_in));
                    const status = shiftStatus(shift, now);
                    return (
                      <TR key={shift.id}>
                        <TD className="tnum whitespace-nowrap">{date}</TD>
                        <TD>
                          <span className="whitespace-nowrap font-medium">{name}</span>
                          {shift.correction_reason ? <span className="block max-w-56 text-xs text-muted">Corrected: {shift.correction_reason}</span> : null}
                        </TD>
                        <TD className="tnum whitespace-nowrap">{timeOf(shift.clock_in)}</TD>
                        <TD className="tnum whitespace-nowrap">{shift.clock_out ? timeOf(shift.clock_out) : "—"}</TD>
                        <TD numeric>{shift.breaks.length && status !== "missed" ? formatMinutes(breakMinutes(shift, now)) : "—"}</TD>
                        <TD numeric>{worked === null ? "—" : formatMinutes(worked)}</TD>
                        <TD>
                          {status === "missed" ? (
                            <Badge tone="danger">Missed clock-out</Badge>
                          ) : status === "working" ? (
                            <Badge tone="success" dot>Working</Badge>
                          ) : status === "break" ? (
                            <Badge tone="warning" dot>On break</Badge>
                          ) : shift.approved_at ? (
                            <Badge tone="success">
                              <Check className="size-3" aria-hidden />
                              Approved
                            </Badge>
                          ) : (
                            <Badge tone="gold">Waiting for approval</Badge>
                          )}
                        </TD>
                        <TD>
                          <div className="flex justify-end gap-2">
                            {shift.clock_out && !shift.approved_at ? (
                              <Button size="sm" loading={approving === shift.id} disabled={approving !== null} onClick={() => void approve(shift.id, [shift.id])} aria-label={`Approve ${name}, ${date}`}>
                                Approve
                              </Button>
                            ) : null}
                            <Button size="sm" variant="outline" onClick={() => setEditing({ shift })} aria-label={`Correct ${name}, ${date}`}>
                              <Pencil aria-hidden />
                              Correct
                            </Button>
                          </div>
                        </TD>
                      </TR>
                    );
                  })}
                </tbody>
              </Table>
            )}
          </Card>
        </div>
      )}

      <Dialog open={editing !== null} onOpenChange={(next) => (next ? undefined : setEditing(null))}>
        <DialogContent size="sm">{editing ? <ShiftForm key={editing.shift?.id ?? "new"} shift={editing.shift} staff={staff} today={today} onClose={() => setEditing(null)} /> : null}</DialogContent>
      </Dialog>
      <Dialog open={editingStaff} onOpenChange={setEditingStaff}>
        <DialogContent size="lg">{editingStaff ? <StaffForm staff={staff} onClose={() => setEditingStaff(false)} /> : null}</DialogContent>
      </Dialog>
      <Dialog open={settingCutOff} onOpenChange={setSettingCutOff}>
        <DialogContent size="sm">
          {settingCutOff ? (
            <CutOffForm
              start={start}
              today={today}
              onClose={() => {
                setOffset(0);
                setSettingCutOff(false);
              }}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function Figure({ label, value, alert, note }: { label: string; value: number; alert?: boolean; note?: string }) {
  return (
    <div>
      <dt className="text-[13px] text-muted">{label}</dt>
      <dd className={cn("tnum mt-1 flex items-center gap-2 font-serif text-3xl leading-none", alert ? "text-danger" : "text-espresso")}>
        {value}
        {alert ? <CircleAlert className="size-5" aria-hidden /> : null}
      </dd>
      {note ? <dd className="mt-1 text-xs text-muted">{note}</dd> : null}
    </div>
  );
}

/** Runs a save, keeping the form open with the reason when it is refused. */
function useSave(onClose: () => void) {
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  async function save(work: () => Promise<unknown>, message: string) {
    setSaving(true);
    setError(null);
    try {
      await work();
      toast.success(message);
      onClose();
    } catch (e) {
      setError(getErrorMessage(e));
      setSaving(false);
    }
  }
  return { saving, error, setError, save };
}

function ShiftForm({ shift, staff, today, onClose }: { shift: Shift | null; staff: StaffMember[]; today: ISODate; onClose: () => void }) {
  const [memberId, setMemberId] = React.useState(shift?.staff_member_id ?? "");
  const [date, setDate] = React.useState<ISODate>(shift ? instantToISODate(shift.clock_in) : today);
  const [inTime, setInTime] = React.useState(shift ? nowTimeInManila(new Date(shift.clock_in)).slice(0, 5) : "");
  const [outTime, setOutTime] = React.useState(shift?.clock_out ? nowTimeInManila(new Date(shift.clock_out)).slice(0, 5) : "");
  const [reason, setReason] = React.useState("");
  const [removing, setRemoving] = React.useState(false);
  const { saving, error, setError, save } = useSave(onClose);
  const name = staff.find((m) => m.id === shift?.staff_member_id)?.name;

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!memberId) return setError("Choose who worked this shift.");
    if (!date || !inTime || !outTime) return setError("Enter both a clock-in and a clock-out time.");
    if (inTime === outTime) return setError("Clock-in and clock-out cannot be the same time.");
    if (reason.trim().length < 3) return setError("Write a short reason, so there is a record of the change.");
    void save(() => saveShift({ id: shift?.id ?? null, memberId, ...shiftInstants(date, inTime, outTime), reason }), shift ? "Shift corrected." : "Shift added.");
  }

  return (
    <>
      <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
        <DialogHeader
          title={shift ? `Correct ${name ?? "this"}'s shift` : "Add a missing shift"}
          description={shift ? formatDate(date) : "For someone who worked but could not clock in."}
        />
        <DialogBody className="space-y-4">
          {shift ? null : (
            <>
              <Field label="Staff">
                {(p) => (
                  <Select {...p} value={memberId} onChange={(e) => setMemberId(e.target.value)}>
                    <option value="">Choose a person</option>
                    {staff.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              <Field label="Date">{(p) => <DatePicker {...p} value={date} onValueChange={setDate} max={today} />}</Field>
            </>
          )}
          <div className="grid grid-cols-2 gap-4">
            <Field label="Clock in">{(p) => <Input {...p} type="time" value={inTime} onChange={(e) => setInTime(e.target.value)} />}</Field>
            <Field label="Clock out">{(p) => <Input {...p} type="time" value={outTime} onChange={(e) => setOutTime(e.target.value)} />}</Field>
          </div>
          {inTime && outTime && outTime < inTime ? <p className="text-[13px] text-muted">Clock out is on {formatDate(addDays(date, 1))}, the next day.</p> : null}
          <Field label="Reason">
            {(p) => <Textarea {...p} rows={2} maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Forgot to clock out" />}
          </Field>
          <FormError message={error} />
        </DialogBody>
        <DialogFooter>
          {shift ? (
            <Button variant="danger-outline" className="sm:mr-auto" onClick={() => setRemoving(true)} disabled={saving}>
              Delete shift
            </Button>
          ) : null}
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" loading={saving}>
            {shift ? "Save changes" : "Add shift"}
          </Button>
        </DialogFooter>
      </form>
      {shift ? (
        <ConfirmDialog
          open={removing}
          onOpenChange={setRemoving}
          title="Delete this shift?"
          description="Its hours will no longer count. The audit log keeps the original times and your reason."
          confirmLabel="Delete shift"
          tone="danger"
          reason={{ label: "Reason", placeholder: "e.g. Clocked in by mistake" }}
          onConfirm={async (text) => {
            await deleteShift(shift.id, text);
            toast.success("Shift deleted.");
            onClose();
          }}
        />
      ) : null}
    </>
  );
}

function StaffForm({ staff, onClose }: { staff: StaffMember[]; onClose: () => void }) {
  type Draft = StaffMemberInput & { key: string; has_pin: boolean };
  const [draft, setDraft] = React.useState<Draft[]>(() => staff.map((m) => ({ ...m, key: m.id, pin: "" })));
  const { saving, error, setError, save } = useSave(onClose);
  const change = (key: string, part: Partial<Draft>) => setDraft((all) => all.map((m) => (m.key === key ? { ...m, ...part } : m)));

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const short = draft.find((m) => m.pin && m.pin.length !== 4);
    if (short) return setError(`The PIN for ${short.name || "the new person"} must be 4 digits.`);
    void save(() => saveStaffMembers(draft.map(({ id, name, job, is_active, pin }) => ({ id, name, job, is_active, pin }))), "Staff list saved.");
  }

  return (
    <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
      <DialogHeader title="Staff and PINs" description="The people on the tablet. Give each PIN privately to its owner. Saved PINs are never shown again; leave the box empty to keep the current one." />
      <DialogBody>
        <ul className="divide-y divide-line">
          {draft.map((m, i) => (
            <li key={m.key} className="grid grid-cols-2 gap-3 py-4 first:pt-0 sm:grid-cols-[1.4fr_1.1fr_7rem_auto] sm:items-end">
              <Field label={`Name ${i + 1}`}>{(p) => <Input {...p} value={m.name} maxLength={60} autoComplete="off" onChange={(e) => change(m.key, { name: e.target.value })} />}</Field>
              <Field label={`Job ${i + 1}`}>{(p) => <Input {...p} value={m.job} maxLength={40} autoComplete="off" onChange={(e) => change(m.key, { job: e.target.value })} />}</Field>
              <Field label={m.has_pin ? `New PIN ${i + 1}` : `Set PIN ${i + 1}`}>
                {(p) => (
                  <Input
                    {...p}
                    className="tnum"
                    value={m.pin}
                    inputMode="numeric"
                    autoComplete="off"
                    placeholder={m.has_pin ? "Unchanged" : "4 digits"}
                    maxLength={4}
                    onChange={(e) => change(m.key, { pin: e.target.value.replace(/\D/g, "") })}
                  />
                )}
              </Field>
              <label className="flex h-10 cursor-pointer items-center gap-2 self-end text-sm text-charcoal">
                <Checkbox checked={m.is_active} onChange={(e) => change(m.key, { is_active: e.target.checked })} aria-label={`Show ${m.name || `person ${i + 1}`} on the tablet`} />
                On tablet
              </label>
            </li>
          ))}
        </ul>
        <Button
          variant="outline"
          className="mt-2"
          onClick={() => setDraft((all) => [...all, { key: crypto.randomUUID(), id: null, name: "", job: "", is_active: true, has_pin: false, pin: "" }])}
        >
          <Plus aria-hidden />
          Add a person
        </Button>
        <div className="mt-4">
          <FormError message={error} />
        </div>
      </DialogBody>
      <DialogFooter>
        <Button variant="outline" onClick={onClose} disabled={saving}>
          Cancel
        </Button>
        <Button type="submit" loading={saving}>
          Save staff
        </Button>
      </DialogFooter>
    </form>
  );
}

function CutOffForm({ start, today, onClose }: { start: ISODate | null; today: ISODate; onClose: () => void }) {
  const [date, setDate] = React.useState<ISODate>(start ?? today);
  const { saving, error, save } = useSave(onClose);
  const first = cutOffFor(date, date);
  return (
    <form
      className="flex min-h-0 flex-1 flex-col"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void save(() => setCutOffStart(date), "Cut-off start saved.");
      }}
    >
      <DialogHeader title="2-week cut-offs" description="Choose the first day. Every cut-off after it covers 14 days." />
      <DialogBody className="space-y-4">
        <Field label="First day">{(p) => <DatePicker {...p} value={date} onValueChange={setDate} />}</Field>
        <p className="text-sm text-muted">
          First cut-off: {formatDateRange(first.from, first.to)}. The next one starts {formatDate(addDays(first.to, 1))}.
        </p>
        {start ? <p className="text-sm text-muted">Changing this regroups the hours already recorded. The shifts themselves stay the same.</p> : null}
        <FormError message={error} />
      </DialogBody>
      <DialogFooter>
        <Button variant="outline" onClick={onClose} disabled={saving}>
          Cancel
        </Button>
        <Button type="submit" loading={saving}>
          Save
        </Button>
      </DialogFooter>
    </form>
  );
}
