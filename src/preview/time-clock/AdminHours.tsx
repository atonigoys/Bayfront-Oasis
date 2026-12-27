import { CircleAlert, Check, ChevronLeft, ChevronRight, ClipboardClock, Pencil, UsersRound } from "lucide-react";
import * as React from "react";
import { visibleNavGroups } from "@/components/admin/navigation";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader } from "@/components/ui/dialog";
import { Badge, Card, CardHeader, EmptyState, Table, TD, TFoot, TH, THead, TR } from "@/components/ui/display";
import { Field } from "@/components/ui/field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { BRAND } from "@/lib/constants";
import { formatDate, formatDateRange, formatTime, instantToISODate, nowTimeInManila } from "@/lib/dates";
import { cn, plural } from "@/lib/utils";
import {
  breakMinutes,
  correctShift,
  currentShift,
  cutOffFor,
  type Employee,
  formatMinutes,
  missedClockOut,
  type Shift,
  shiftCutOff,
  shiftsIn,
  statusOf,
  summarize,
  validateEmployees,
  workedMinutes,
} from "./logic";
import { useNow } from "./store";

const timeOf = (instant: string) => formatTime(nowTimeInManila(new Date(instant)));

interface AdminProps {
  employees: Employee[];
  shifts: Shift[];
  update: (change: (shifts: Shift[]) => Shift[]) => void;
  saveEmployees: (employees: Employee[]) => void;
}

/** The dashboard's frame with Staff hours in its menu. The other pages are named but not part of the preview. */
export function AdminHours(props: AdminProps) {
  return (
    <div className="flex-1 bg-ivory lg:grid lg:grid-cols-[16.5rem_minmax(0,1fr)]">
      <aside className="hidden bg-espresso lg:block">
        <div className="flex items-center gap-3 px-6 pb-7 pt-7">
          <img src={BRAND.emblem} alt="" width={48} height={48} className="size-12 shrink-0" />
          <span className="min-w-0 flex-1">
            <img src={BRAND.wordmarkLight} alt={BRAND.name} width={1400} height={272} className="block h-auto w-full" />
            <span className="mt-1 block text-xs text-gold">Management</span>
          </span>
        </div>
        <div className="px-3 pb-8">
          {visibleNavGroups(true).map((group, index) => (
            <div key={group.label ?? index} className={cn(index > 0 && "mt-6")}>
              {group.label ? <p className="mb-1.5 px-3 text-xs text-ivory/60">{group.label}</p> : null}
              <ul className="space-y-0.5 text-sm">
                {group.items.map((item) => (
                  <React.Fragment key={item.to}>
                    <li className="flex items-center gap-3 px-3 py-2 text-ivory/60">
                      <item.icon className="size-4 shrink-0" aria-hidden />
                      {item.label}
                    </li>
                    {item.to === "/admin/staff" ? (
                      <li
                        aria-current="page"
                        className="relative flex items-center gap-3 rounded-sm bg-walnut px-3 py-2 font-medium text-gold before:absolute before:inset-y-1.5 before:left-0 before:w-0.5 before:rounded-full before:bg-gold"
                      >
                        <ClipboardClock className="size-4 shrink-0" aria-hidden />
                        Staff hours
                      </li>
                    ) : null}
                  </React.Fragment>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </aside>
      <main className="min-w-0 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        <div className="mx-auto max-w-6xl">
          <HoursPage {...props} />
        </div>
      </main>
    </div>
  );
}

function HoursPage({ employees, shifts, update, saveEmployees }: AdminProps) {
  const now = useNow(5000);
  const [offset, setOffset] = React.useState(0);
  const [person, setPerson] = React.useState("all");
  const [correcting, setCorrecting] = React.useState<Shift | null>(null);
  const [editingStaff, setEditingStaff] = React.useState(false);

  const nameOf = (id: string) => employees.find((e) => e.id === id)?.name ?? "Unknown";
  const period = cutOffFor(instantToISODate(now), offset);
  const inPeriod = shiftsIn(shifts, period);
  const summary = summarize(employees, inPeriod, now);
  const totals = summary.reduce((t, s) => ({ approved: t.approved + s.approved, waiting: t.waiting + s.waiting }), { approved: 0, waiting: 0 });
  const statuses = employees.map((e) => statusOf(currentShift(shifts, e.id, now)));
  const waiting = inPeriod.filter((s) => s.out && !s.approved);
  const missed = inPeriod.filter((s) => missedClockOut(s, now)).length;
  const rows = inPeriod.filter((s) => person === "all" || s.employeeId === person).sort((a, b) => b.in.localeCompare(a.in));
  const hasEarlier = shifts.some((s) => shiftCutOff(s).from < period.from);

  const approve = (ids: string[]) => update((all) => all.map((s) => (ids.includes(s.id) && s.out ? { ...s, approved: true } : s)));

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl text-espresso">Staff hours</h1>
          <p className="mt-1 max-w-xl text-sm text-muted">Hours appear here as soon as staff clock in. Each cut-off covers 2 weeks.</p>
        </div>
        <Button variant="outline" onClick={() => setEditingStaff(true)}>
          <UsersRound aria-hidden />
          Edit staff names
        </Button>
      </div>

      <div className="mt-6 flex items-center gap-2" role="group" aria-label="Cut-off period">
        <Button variant="outline" size="icon" aria-label="Previous cut-off" disabled={!hasEarlier} onClick={() => setOffset((o) => o - 1)}>
          <ChevronLeft aria-hidden />
        </Button>
        <div className="min-w-48 text-center" aria-live="polite">
          <p className="text-xs text-muted">{offset === 0 ? "Current cut-off" : offset === -1 ? "Previous cut-off" : "Earlier cut-off"}</p>
          <p className="tnum text-[15px] font-semibold text-charcoal">{formatDateRange(period.from, period.to)}</p>
        </div>
        <Button variant="outline" size="icon" aria-label="Next cut-off" disabled={offset === 0} onClick={() => setOffset((o) => o + 1)}>
          <ChevronRight aria-hidden />
        </Button>
      </div>

      <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-5 border-y border-line-strong py-5 md:grid-cols-4">
        <Figure label="Working now" value={statuses.filter((s) => s === "working").length} />
        <Figure label="On break now" value={statuses.filter((s) => s === "break").length} />
        <Figure label="Shifts waiting for approval" value={waiting.length} />
        <Figure label="Missed clock-outs" value={missed} alert={missed > 0} />
      </dl>

      <Card className="mt-6">
        <CardHeader className="pb-3" title="Hours per staff" description="Finished shifts in this cut-off, without breaks." />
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
            {summary.map((s) => (
              <TR key={s.employee.id}>
                <TD>
                  <span className="whitespace-nowrap font-medium">{s.employee.name}</span>
                  {s.missed ? <span className="block text-xs font-medium text-danger">{plural(s.missed, "missed clock-out")}</span> : null}
                </TD>
                <TD numeric>{s.days}</TD>
                <TD numeric>{formatMinutes(s.approved)}</TD>
                <TD numeric>{formatMinutes(s.waiting)}</TD>
                <TD numeric className="font-semibold">
                  {formatMinutes(s.approved + s.waiting)}
                </TD>
              </TR>
            ))}
          </tbody>
          <TFoot>
            <tr>
              <TD colSpan={2}>All staff</TD>
              <TD numeric>{formatMinutes(totals.approved)}</TD>
              <TD numeric>{formatMinutes(totals.waiting)}</TD>
              <TD numeric>{formatMinutes(totals.approved + totals.waiting)}</TD>
            </tr>
          </TFoot>
        </Table>
      </Card>

      <Card className="mt-6">
        <CardHeader
          className="pb-3"
          title="Shifts"
          action={
            <>
              <Select aria-label="Show shifts for" value={person} onChange={(e) => setPerson(e.target.value)}>
                <option value="all">All staff</option>
                {employees.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name}
                  </option>
                ))}
              </Select>
              {rows.some((s) => s.out && !s.approved) ? (
                <Button onClick={() => approve(rows.filter((s) => s.out && !s.approved).map((s) => s.id))}>
                  Approve all {rows.filter((s) => s.out && !s.approved).length}
                </Button>
              ) : null}
            </>
          }
        />
        {rows.length === 0 ? (
          <EmptyState title="No shifts in this cut-off" description="Shifts appear here when staff clock in on the tablet." />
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
                const name = nameOf(shift.employeeId);
                const date = formatDate(instantToISODate(shift.in));
                return (
                  <TR key={shift.id}>
                    <TD className="tnum whitespace-nowrap">{date}</TD>
                    <TD>
                      <span className="whitespace-nowrap font-medium">{name}</span>
                      {shift.correction ? <span className="block max-w-56 text-xs text-muted">Corrected: {shift.correction}</span> : null}
                    </TD>
                    <TD className="tnum whitespace-nowrap">{timeOf(shift.in)}</TD>
                    <TD className="tnum whitespace-nowrap">{shift.out ? timeOf(shift.out) : "—"}</TD>
                    <TD numeric>{shift.breaks.length ? formatMinutes(breakMinutes(shift, now)) : "—"}</TD>
                    <TD numeric>{worked === null ? "—" : formatMinutes(worked)}</TD>
                    <TD>
                      <ShiftStatus shift={shift} now={now} />
                    </TD>
                    <TD>
                      <div className="flex justify-end gap-2">
                        {shift.out && !shift.approved ? (
                          <Button size="sm" onClick={() => approve([shift.id])} aria-label={`Approve ${name}, ${date}`}>
                            Approve
                          </Button>
                        ) : null}
                        {shift.out || missedClockOut(shift, now) ? (
                          <Button size="sm" variant="outline" onClick={() => setCorrecting(shift)} aria-label={`Correct ${name}, ${date}`}>
                            <Pencil aria-hidden />
                            Correct
                          </Button>
                        ) : null}
                      </div>
                    </TD>
                  </TR>
                );
              })}
            </tbody>
          </Table>
        )}
      </Card>

      <Dialog open={correcting !== null} onOpenChange={(open) => (open ? undefined : setCorrecting(null))}>
        <DialogContent size="sm">
          {correcting ? (
            <CorrectForm
              key={correcting.id}
              shift={correcting}
              name={nameOf(correcting.employeeId)}
              onSave={(next) => {
                update((all) => all.map((s) => (s.id === next.id ? next : s)));
                setCorrecting(null);
              }}
              onCancel={() => setCorrecting(null)}
            />
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={editingStaff} onOpenChange={setEditingStaff}>
        <DialogContent size="md">
          {editingStaff ? (
            <StaffForm
              employees={employees}
              onSave={(next) => {
                saveEmployees(next);
                setEditingStaff(false);
              }}
              onCancel={() => setEditingStaff(false)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function Figure({ label, value, alert }: { label: string; value: number; alert?: boolean }) {
  return (
    <div>
      <dt className="text-[13px] text-muted">{label}</dt>
      <dd className={cn("tnum mt-1 flex items-center gap-2 font-serif text-3xl leading-none", alert ? "text-danger" : "text-espresso")}>
        {value}
        {alert ? <CircleAlert className="size-5" aria-hidden /> : null}
      </dd>
    </div>
  );
}

function ShiftStatus({ shift, now }: { shift: Shift; now: Date }) {
  if (missedClockOut(shift, now)) return <Badge tone="danger">Missed clock-out</Badge>;
  const status = statusOf(shift);
  if (status === "working") return <Badge tone="success" dot>Working</Badge>;
  if (status === "break") return <Badge tone="warning" dot>On break</Badge>;
  if (shift.approved) {
    return (
      <Badge tone="success">
        <Check className="size-3" aria-hidden />
        Approved
      </Badge>
    );
  }
  return <Badge tone="gold">Waiting for approval</Badge>;
}

function StaffForm({ employees, onSave, onCancel }: { employees: Employee[]; onSave: (employees: Employee[]) => void; onCancel: () => void }) {
  const [draft, setDraft] = React.useState(employees);
  const [error, setError] = React.useState<string | null>(null);
  const change = (id: string, part: Partial<Employee>) => setDraft((all) => all.map((e) => (e.id === id ? { ...e, ...part } : e)));

  function submit(event: React.FormEvent) {
    event.preventDefault();
    try {
      onSave(validateEmployees(draft));
    } catch (e) {
      setError(e instanceof Error ? e.message : "The names could not be saved.");
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
      <DialogHeader title="Edit staff names" description="The tablet shows the new names right away. Recorded hours stay with the same person." />
      <DialogBody className="space-y-3">
        {draft.map((e, i) => (
          <div key={e.id} className="grid grid-cols-2 gap-3">
            <Field label={`Staff ${i + 1} name`}>{(p) => <Input {...p} value={e.name} maxLength={60} autoComplete="off" onChange={(ev) => change(e.id, { name: ev.target.value })} />}</Field>
            <Field label={`Staff ${i + 1} job`}>{(p) => <Input {...p} value={e.job} maxLength={40} autoComplete="off" onChange={(ev) => change(e.id, { job: ev.target.value })} />}</Field>
          </div>
        ))}
        {error ? (
          <p role="alert" className="text-[13px] font-medium text-danger">
            {error}
          </p>
        ) : null}
      </DialogBody>
      <DialogFooter>
        <Button variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit">Save names</Button>
      </DialogFooter>
    </form>
  );
}

function CorrectForm({ shift, name, onSave, onCancel }: { shift: Shift; name: string; onSave: (shift: Shift) => void; onCancel: () => void }) {
  const [inTime, setInTime] = React.useState(nowTimeInManila(new Date(shift.in)));
  const [outTime, setOutTime] = React.useState(shift.out ? nowTimeInManila(new Date(shift.out)) : "");
  const [reason, setReason] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);

  function submit(event: React.FormEvent) {
    event.preventDefault();
    try {
      onSave(correctShift(shift, inTime, outTime, reason, new Date()));
    } catch (e) {
      setError(e instanceof Error ? e.message : "The change could not be saved.");
    }
  }

  return (
    <form onSubmit={submit} noValidate>
      <DialogHeader title={`Correct ${name}'s times`} description={`Shift on ${formatDate(instantToISODate(shift.in))}`} />
      <DialogBody className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <Field label="Clock in">{(p) => <Input {...p} type="time" value={inTime} onChange={(e) => setInTime(e.target.value)} />}</Field>
          <Field label="Clock out">{(p) => <Input {...p} type="time" value={outTime} onChange={(e) => setOutTime(e.target.value)} />}</Field>
        </div>
        <Field label="Reason">{(p) => <Textarea {...p} rows={2} maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Forgot to clock out" />}</Field>
        {error ? (
          <p role="alert" className="text-[13px] font-medium text-danger">
            {error}
          </p>
        ) : null}
      </DialogBody>
      <DialogFooter>
        <Button variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit">Save changes</Button>
      </DialogFooter>
    </form>
  );
}
