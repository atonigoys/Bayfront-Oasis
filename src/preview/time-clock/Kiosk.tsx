import { ArrowLeft, Check, Coffee, Delete, LogIn, LogOut, Play } from "lucide-react";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { BRAND } from "@/lib/constants";
import { formatDate, formatTime, instantToISODate, nowTimeInManila } from "@/lib/dates";
import { cn, initials } from "@/lib/utils";
import {
  ACTIONS,
  type Action,
  applyAction,
  currentShift,
  type Employee,
  formatMinutes,
  LOCK_SECONDS,
  MAX_ATTEMPTS,
  PIN_LENGTH,
  PREVIEW_PIN,
  type Shift,
  type Status,
  statusOf,
  workedMinutes,
} from "./logic";
import { useNow } from "./store";

type Step =
  | { name: "names" }
  | { name: "pin"; employee: Employee }
  | { name: "actions"; employee: Employee }
  | { name: "done"; employee: Employee; action: Action; time: string; worked: number | null };

const IDLE_SECONDS = 20;
const DONE_SECONDS = 6;

const statusText: Record<Status, string> = { out: "Not clocked in", working: "Working", break: "On break" };
const statusTone: Record<Status, string> = { out: "text-muted", working: "text-success", break: "text-warning" };

const actionInfo: Record<Action, { label: string; done: string; icon: typeof LogIn }> = {
  in: { label: "Clock in", done: "Clocked in", icon: LogIn },
  "break-start": { label: "Start break", done: "Break started", icon: Coffee },
  "break-end": { label: "End break", done: "Back from break", icon: Play },
  out: { label: "Clock out", done: "Clocked out", icon: LogOut },
};

const firstName = (employee: Employee) => employee.name.split(" ")[0];

function StepHeading({ children }: { children: React.ReactNode }) {
  const ref = React.useRef<HTMLHeadingElement>(null);
  React.useEffect(() => ref.current?.focus({ preventScroll: true }), []);
  return (
    <h1 ref={ref} tabIndex={-1} className="font-serif text-3xl leading-tight text-espresso outline-none sm:text-4xl">
      {children}
    </h1>
  );
}

export function Kiosk({ employees, shifts, update }: { employees: Employee[]; shifts: Shift[]; update: (change: (shifts: Shift[]) => Shift[]) => void }) {
  const now = useNow();
  const [step, setStep] = React.useState<Step>({ name: "names" });
  const [error, setError] = React.useState<string | null>(null);
  // Wrong tries per person, kept while the page is open so going back does not reset the count.
  const [tries, setTries] = React.useState<Record<string, { wrong: number; until: number }>>({});
  const [activity, setActivity] = React.useState(0);

  const restart = React.useCallback(() => {
    setError(null);
    setStep({ name: "names" });
  }, []);

  // Never leave one person's screen open for the next.
  React.useEffect(() => {
    if (step.name === "names") return;
    const timer = window.setTimeout(restart, (step.name === "done" ? DONE_SECONDS : IDLE_SECONDS) * 1000);
    return () => window.clearTimeout(timer);
  }, [step, activity, restart]);

  function checkPin(employee: Employee, pin: string): boolean {
    if (pin === PREVIEW_PIN) {
      setTries((t) => ({ ...t, [employee.id]: { wrong: 0, until: 0 } }));
      setStep({ name: "actions", employee });
      return true;
    }
    setTries((t) => {
      const wrong = (t[employee.id]?.wrong ?? 0) + 1;
      const locked = wrong >= MAX_ATTEMPTS;
      return { ...t, [employee.id]: { wrong: locked ? 0 : wrong, until: locked ? Date.now() + LOCK_SECONDS * 1000 : 0 } };
    });
    return false;
  }

  function record(employee: Employee, action: Action) {
    const at = new Date();
    try {
      const open = currentShift(shifts, employee.id, at);
      update((latest) => applyAction(latest, employee.id, action, at));
      const worked = action === "out" && open ? workedMinutes({ ...open, out: at.toISOString() }, at) : null;
      setStep({ name: "done", employee, action, time: formatTime(nowTimeInManila(at)), worked });
    } catch (e) {
      setError(e instanceof Error ? e.message : "That could not be recorded. Please try again.");
    }
  }

  const [clock, period] = formatTime(nowTimeInManila(now)).split(" ");
  const working = employees.filter((e) => statusOf(currentShift(shifts, e.id, now)) !== "out").length;

  return (
    <div className="grid flex-1 grid-rows-[auto_1fr] md:grid-cols-[minmax(17rem,2fr)_3fr] md:grid-rows-1" onPointerDown={() => setActivity((n) => n + 1)} onKeyDown={() => setActivity((n) => n + 1)}>
      <aside className="flex items-center justify-between gap-6 bg-espresso px-5 py-5 text-ivory md:flex-col md:items-start md:px-10 md:py-10">
        <img src={BRAND.wordmarkLight} alt={BRAND.name} width={1400} height={272} className="h-auto w-32 md:w-56" />
        <div className="text-right md:text-left">
          <p className="tnum whitespace-nowrap font-serif text-4xl leading-none md:text-7xl lg:text-8xl">
            {clock}
            <span className="ml-2 text-lg text-gold md:text-3xl">{period}</span>
          </p>
          <p className="mt-2 text-sm text-ivory/75 md:mt-4 md:text-lg">{formatDate(instantToISODate(now), "full")}</p>
        </div>
        <p className="hidden text-sm text-ivory/75 md:block">{working === 1 ? "1 person is" : `${working} people are`} clocked in</p>
      </aside>

      <main className="flex flex-col justify-center bg-ivory px-4 py-8 sm:px-10">
        <div className="mx-auto w-full max-w-2xl">
          {step.name === "names" ? (
            <>
              <StepHeading>Tap your name</StepHeading>
              <ul className="mt-6 grid gap-3 sm:grid-cols-2">
                {employees.map((employee) => {
                  const status = statusOf(currentShift(shifts, employee.id, now));
                  return (
                    <li key={employee.id}>
                      <button
                        type="button"
                        onClick={() => setStep({ name: "pin", employee })}
                        className="flex min-h-20 w-full items-center gap-4 rounded-md border border-line-strong bg-white px-4 py-3 text-left transition-colors hover:border-walnut-soft/60 hover:bg-sand active:bg-beige"
                      >
                        <span className="grid size-11 shrink-0 place-items-center rounded-full bg-espresso text-sm font-semibold text-gold" aria-hidden>
                          {initials(employee.name)}
                        </span>
                        <span className="min-w-0">
                          <span className="block text-lg font-medium leading-snug text-charcoal">{employee.name}</span>
                          <span className={cn("block text-sm", statusTone[status])}>{statusText[status]}</span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </>
          ) : null}

          {step.name === "pin" ? (
            <PinPad
              key={step.employee.id}
              employee={step.employee}
              wrong={tries[step.employee.id]?.wrong ?? 0}
              lockedFor={Math.max(0, Math.ceil(((tries[step.employee.id]?.until ?? 0) - now.getTime()) / 1000))}
              onCheck={(pin) => checkPin(step.employee, pin)}
              onBack={restart}
            />
          ) : null}

          {step.name === "actions" ? (
            <ActionChoice employee={step.employee} shifts={shifts} now={now} error={error} onChoose={(action) => record(step.employee, action)} onBack={restart} />
          ) : null}

          {step.name === "done" ? (
            <div role="status" className="text-center">
              <span className="mx-auto grid size-20 place-items-center rounded-full bg-success-wash text-success">
                <Check className="size-10" aria-hidden />
              </span>
              <div className="mt-6">
                <StepHeading>
                  {firstName(step.employee)}, {actionInfo[step.action].done.toLowerCase()} at {step.time}
                </StepHeading>
              </div>
              {step.worked !== null ? <p className="mt-3 text-lg text-muted">You worked {formatMinutes(step.worked)}, not counting breaks.</p> : null}
              <Button size="xl" variant="outline" className="mt-8" onClick={restart}>
                Done
              </Button>
            </div>
          ) : null}
        </div>
      </main>
    </div>
  );
}

function PinPad({
  employee,
  wrong,
  lockedFor,
  onCheck,
  onBack,
}: {
  employee: Employee;
  wrong: number;
  lockedFor: number;
  onCheck: (pin: string) => boolean;
  onBack: () => void;
}) {
  const [pin, setPin] = React.useState("");
  const locked = lockedFor > 0;

  function press(key: string) {
    if (locked) return;
    if (key === "back") return setPin((p) => p.slice(0, -1));
    const next = pin + key;
    if (next.length < PIN_LENGTH) return setPin(next);
    if (!onCheck(next)) setPin("");
  }

  // A keyboard works too, for a PC instead of a tablet.
  React.useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (/^\d$/.test(event.key)) press(event.key);
      else if (event.key === "Backspace") press("back");
      else if (event.key === "Escape") onBack();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const left = MAX_ATTEMPTS - wrong;
  const message = locked
    ? `Too many wrong tries. Try again in ${lockedFor} seconds.`
    : wrong > 0 && pin.length === 0
      ? `That PIN is not right. ${left} ${left === 1 ? "try" : "tries"} left.`
      : "";
  const keyClass =
    "grid h-16 place-items-center rounded-md border border-line-strong bg-white font-sans text-2xl font-medium text-charcoal transition-colors hover:bg-sand active:bg-beige disabled:opacity-40 sm:h-[4.5rem]";

  return (
    <div className="mx-auto max-w-sm">
      <Button variant="ghost" size="lg" className="-ml-4 mb-3" onClick={onBack}>
        <ArrowLeft aria-hidden />
        Not {firstName(employee)}?
      </Button>
      <StepHeading>Hi {firstName(employee)}, enter your PIN</StepHeading>
      <div className="mt-6 flex gap-4" role="img" aria-label={`${pin.length} of ${PIN_LENGTH} digits entered`}>
        {Array.from({ length: PIN_LENGTH }, (_, i) => (
          <span key={i} className={cn("size-5 rounded-full border-2", i < pin.length ? "border-espresso bg-espresso" : "border-walnut-soft/50")} />
        ))}
      </div>
      <p role="alert" className="mt-3 min-h-6 text-[15px] font-medium text-danger">
        {message}
      </p>
      <div className="mt-3 grid grid-cols-3 gap-3">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((n) => (
          <button key={n} type="button" className={keyClass} disabled={locked} onClick={() => press(n)}>
            {n}
          </button>
        ))}
        <button type="button" className={cn(keyClass, "col-start-2")} disabled={locked} onClick={() => press("0")}>
          0
        </button>
        <button type="button" className={keyClass} disabled={locked || !pin} onClick={() => press("back")} aria-label="Delete the last digit">
          <Delete className="size-6" aria-hidden />
        </button>
      </div>
    </div>
  );
}

function ActionChoice({
  employee,
  shifts,
  now,
  error,
  onChoose,
  onBack,
}: {
  employee: Employee;
  shifts: Shift[];
  now: Date;
  error: string | null;
  onChoose: (action: Action) => void;
  onBack: () => void;
}) {
  const shift = currentShift(shifts, employee.id, now);
  const status = statusOf(shift);
  const openBreak = shift?.breaks.find((b) => !b.end);
  return (
    <div>
      <StepHeading>
        {status === "out" ? `Hi ${firstName(employee)}, ready to start?` : status === "break" ? `${firstName(employee)}, you are on break` : `${firstName(employee)}, you are working`}
      </StepHeading>
      <p className="mt-2 text-lg text-muted">
        {openBreak
          ? `Break started at ${formatTime(nowTimeInManila(new Date(openBreak.start)))}.`
          : shift
            ? `Clocked in at ${formatTime(nowTimeInManila(new Date(shift.in)))}. ${formatMinutes(workedMinutes(shift, now) ?? 0)} worked so far.`
            : "You are not clocked in."}
      </p>
      <div className="mt-8 grid gap-3 sm:grid-cols-2">
        {ACTIONS[status].map((action, i, all) => {
          const { label, icon: Icon } = actionInfo[action];
          return (
            <Button
              key={action}
              variant={all.length === 1 || action === "out" ? "primary" : "outline"}
              className={cn("h-24 gap-3 rounded-md text-xl [&_svg]:size-6", all.length === 1 && "sm:col-span-2")}
              onClick={() => onChoose(action)}
              data-order={i}
            >
              <Icon aria-hidden />
              {label}
            </Button>
          );
        })}
      </div>
      {error ? (
        <p role="alert" className="mt-4 text-[15px] font-medium text-danger">
          {error}
        </p>
      ) : null}
      <Button variant="ghost" size="lg" className="-ml-4 mt-4" onClick={onBack}>
        Cancel
      </Button>
    </div>
  );
}
