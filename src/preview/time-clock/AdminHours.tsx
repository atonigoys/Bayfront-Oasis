import { Check, CircleAlert, Pencil } from "lucide-react";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader } from "@/components/ui/dialog";
import { Badge, Card, EmptyState, Table, TD, TFoot, TH, THead, TR } from "@/components/ui/display";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { addDays, formatDate, formatTime, instantToISODate, nowTimeInManila } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { breakMinutes, correctShift, currentShift, EMPLOYEES, formatMinutes, missedClockOut, type Shift, statusOf, workedMinutes } from "./logic";
import { useNow } from "./store";

const nameOf = (id: string) => EMPLOYEES.find((e) => e.id === id)?.name ?? "Unknown";
const timeOf = (instant: string) => formatTime(nowTimeInManila(new Date(instant)));

type Day = "today" | "earlier";

export function AdminHours({ shifts, update }: { shifts: Shift[]; update: (change: (shifts: Shift[]) => Shift[]) => void }) {
  const now = useNow(5000);
  const [day, setDay] = React.useState<Day>("today");
  const [editing, setEditing] = React.useState<Shift | null>(null);
  const today = instantToISODate(now);

  const isToday = (s: Shift) => instantToISODate(s.in) === today || currentShift(shifts, s.employeeId, now)?.id === s.id;
  const rows = shifts.filter((s) => (day === "today" ? isToday(s) : !isToday(s))).sort((a, b) => b.in.localeCompare(a.in));
  const statuses = EMPLOYEES.map((e) => statusOf(currentShift(shifts, e.id, now)));
  const missed = shifts.filter((s) => missedClockOut(s, now)).length;
  const waiting = shifts.filter((s) => s.out && !s.approved).length;
  const total = rows.reduce((sum, s) => sum + (workedMinutes(s, now) ?? 0), 0);

  const approve = (id: string) => update((all) => all.map((s) => (s.id === id && s.out ? { ...s, approved: true } : s)));

  return (
    <main className="flex-1 bg-ivory px-4 py-6 sm:px-8 sm:py-8">
      <div className="mx-auto max-w-6xl">
        <h1 className="font-serif text-3xl text-espresso">Staff hours</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted">Hours appear here as soon as staff clock in. Approve finished shifts so they can count toward payroll.</p>

        <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-5 border-y border-line-strong py-5 lg:grid-cols-4">
          <Figure label="Working now" value={statuses.filter((s) => s === "working").length} />
          <Figure label="On break" value={statuses.filter((s) => s === "break").length} />
          <Figure label="Waiting for approval" value={waiting} />
          <Figure label="Missed clock-outs" value={missed} alert={missed > 0} />
        </dl>

        <div className="mt-6 flex flex-wrap items-center gap-2" role="group" aria-label="Which shifts to show">
          {(["today", "earlier"] as const).map((value) => (
            <Button key={value} variant={day === value ? "primary" : "outline"} aria-pressed={day === value} onClick={() => setDay(value)}>
              {value === "today" ? "Today" : "Earlier"}
            </Button>
          ))}
          <p className="ml-1 text-[13px] text-muted">{day === "today" ? formatDate(today) : `Up to ${formatDate(addDays(today, -1))}`}</p>
        </div>

        <Card className="mt-4">
          {rows.length === 0 ? (
            <EmptyState title="No shifts to show" description="Shifts appear here when staff clock in on the tablet." />
          ) : (
            <Table>
              <THead>
                <tr>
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
                  return (
                    <TR key={shift.id}>
                      <TD>
                        <span className="whitespace-nowrap font-medium">{name}</span>
                        {day === "earlier" ? <span className="block whitespace-nowrap text-xs text-muted">{formatDate(instantToISODate(shift.in))}</span> : null}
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
                            <Button size="sm" onClick={() => approve(shift.id)} aria-label={`Approve ${name}'s shift`}>
                              Approve
                            </Button>
                          ) : null}
                          {shift.out || missedClockOut(shift, now) ? (
                            <Button size="sm" variant="outline" onClick={() => setEditing(shift)} aria-label={`Correct ${name}'s times`}>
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
              <TFoot>
                <tr>
                  <TD colSpan={4}>Total hours shown</TD>
                  <TD numeric>{formatMinutes(total)}</TD>
                  <TD colSpan={2} />
                </tr>
              </TFoot>
            </Table>
          )}
        </Card>
      </div>

      <Dialog open={editing !== null} onOpenChange={(open) => (open ? undefined : setEditing(null))}>
        <DialogContent size="sm">
          {editing ? (
            <CorrectForm
              key={editing.id}
              shift={editing}
              onSave={(next) => {
                update((all) => all.map((s) => (s.id === next.id ? next : s)));
                setEditing(null);
              }}
              onCancel={() => setEditing(null)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </main>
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

function CorrectForm({ shift, onSave, onCancel }: { shift: Shift; onSave: (shift: Shift) => void; onCancel: () => void }) {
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
      <DialogHeader title={`Correct ${nameOf(shift.employeeId)}'s times`} description={`Shift on ${formatDate(instantToISODate(shift.in))}`} />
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
