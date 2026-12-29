import { ArrowLeft, Check, Coffee, Delete, LoaderCircle, LogIn, LogOut, Play, WifiOff } from "lucide-react";
import * as React from "react";
import { Link, Navigate } from "react-router";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { EmptyState, ErrorState, LoadingBlock } from "@/components/ui/display";
import { AuthShell } from "@/features/auth/AuthShell";
import { useAuth } from "@/features/auth/AuthProvider";
import { ServerUnreachable } from "@/features/auth/guards";
import { type BoardMember, checkPin, type ClockCheck, type ClockRecord, recordClock, refreshBoard, useClockBoard } from "@/features/time-clock/api";
import { type ClockAction, type ClockStatus, formatMinutes, nextActions } from "@/features/time-clock/logic";
import { BRAND } from "@/lib/constants";
import { formatDate, formatTime, instantToISODate, nowTimeInManila } from "@/lib/dates";
import { getErrorMessage } from "@/lib/errors";
import { cn, initials } from "@/lib/utils";

const PIN_LENGTH = 4;
const IDLE_SECONDS = 20;
const DONE_SECONDS = 6;

type Step =
  | { name: "names" }
  | { name: "pin"; member: BoardMember }
  | { name: "actions"; member: BoardMember; pin: string; check: ClockCheck }
  | { name: "done"; member: BoardMember; record: ClockRecord };

const statusText: Record<ClockStatus, string> = { out: "Not clocked in", working: "Working", break: "On break" };
const statusTone: Record<ClockStatus, string> = { out: "text-muted", working: "text-success", break: "text-warning" };
const actionInfo: Record<ClockAction, { label: string; done: string; icon: typeof LogIn }> = {
  in: { label: "Clock in", done: "clocked in", icon: LogIn },
  break_start: { label: "Start break", done: "break started", icon: Coffee },
  break_end: { label: "End break", done: "back from break", icon: Play },
  out: { label: "Clock out", done: "clocked out", icon: LogOut },
};

const firstName = (member: BoardMember) => member.name.split(" ")[0];
const timeOf = (instant: string | null) => (instant ? formatTime(nowTimeInManila(new Date(instant))) : "");

/** The shared tablet. Only its own account may use it; the database refuses everyone else too. */
export default function TimeClockPage() {
  const { status, profile, signOut } = useAuth();

  React.useEffect(() => {
    const before = document.title;
    document.title = `Time Clock · ${BRAND.name}`;
    return () => {
      document.title = before;
    };
  }, []);

  if (status === "loading") return <LoadingBlock className="min-h-dvh" label="Opening the time clock" />;
  if (status === "unreachable") return <ServerUnreachable />;
  if (status === "signed_out") return <Navigate to="/admin/login" replace />;
  if (status === "no_access" || !profile?.is_time_clock) {
    return (
      <AuthShell title="This is the staff time clock">
        <p className="text-sm leading-relaxed text-muted">
          You are signed in with a dashboard account. The time clock has its own account, so staff who clock in cannot open the dashboard. Sign out, then sign in with the time clock account.
        </p>
        <div className="mt-6 space-y-2">
          <Button className="w-full" onClick={() => void signOut()}>
            Sign out
          </Button>
          {status === "ready" ? (
            <Button asChild className="w-full" variant="outline">
              <Link to="/admin">Back to the dashboard</Link>
            </Button>
          ) : null}
        </div>
      </AuthShell>
    );
  }
  return <Clock />;
}

function useNow(offset: number): Date {
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return new Date(now + offset);
}

function Clock() {
  const { signOut } = useAuth();
  const board = useClockBoard(true);
  const now = useNow(board.data?.offset ?? 0);
  const [step, setStep] = React.useState<Step>({ name: "names" });
  const [activity, setActivity] = React.useState(0);
  const [leaving, setLeaving] = React.useState(false);

  const restart = React.useCallback(() => {
    setStep({ name: "names" });
    void refreshBoard();
  }, []);

  // Never leave one person's screen open for the next.
  React.useEffect(() => {
    if (step.name === "names") return;
    const timer = window.setTimeout(restart, (step.name === "done" ? DONE_SECONDS : IDLE_SECONDS) * 1000);
    return () => window.clearTimeout(timer);
  }, [step, activity, restart]);

  const staff = board.data?.staff ?? [];
  const here = staff.filter((m) => m.status !== "out").length;
  const [clock, period] = formatTime(nowTimeInManila(now)).split(" ");
  const touched = () => setActivity((n) => n + 1);

  return (
    <div className="grid min-h-dvh grid-rows-[auto_1fr] md:grid-cols-[minmax(17rem,2fr)_3fr] md:grid-rows-1" onPointerDown={touched} onKeyDown={touched}>
      <aside className="flex items-center justify-between gap-6 bg-espresso px-5 py-5 text-ivory md:sticky md:top-0 md:h-dvh md:flex-col md:items-start md:px-10 md:py-10">
        <img src={BRAND.wordmarkLight} alt={BRAND.name} width={1400} height={272} className="h-auto w-32 md:w-56" />
        <div className="text-right md:text-left">
          <p className="tnum whitespace-nowrap font-serif text-4xl leading-none md:text-7xl lg:text-8xl">
            {clock}
            <span className="ml-2 text-lg text-gold md:text-3xl">{period}</span>
          </p>
          <p className="mt-2 text-sm text-ivory/75 md:mt-4 md:text-lg">{formatDate(instantToISODate(now), "full")}</p>
        </div>
        <div className="hidden w-full items-center justify-between gap-4 text-sm text-ivory/75 md:flex">
          <p>{board.data ? `${here === 1 ? "1 person is" : `${here} people are`} clocked in` : null}</p>
          <SignOutButton onClick={() => setLeaving(true)} />
        </div>
      </aside>

      <main className="flex flex-col justify-center bg-ivory px-4 py-8 sm:px-10">
        <div className="mx-auto w-full max-w-2xl">
          {board.isError && board.data ? (
            <p role="alert" className="mb-6 flex items-center gap-3 rounded-md bg-danger-wash px-4 py-3 text-[15px] font-medium text-danger">
              <WifiOff className="size-5 shrink-0" aria-hidden />
              No connection. Clocking in will not work until the internet is back.
            </p>
          ) : null}

          {step.name === "names" ? (
            board.isPending ? (
              <LoadingBlock label="Loading the staff list" />
            ) : !board.data ? (
              <ErrorState title="The time clock could not be loaded" error={board.error} onRetry={() => void board.refetch()} />
            ) : staff.length === 0 ? (
              <EmptyState title="No staff on the time clock" description="An administrator can add people on the Staff hours page." />
            ) : (
              <NameList staff={staff} onChoose={(member) => setStep({ name: "pin", member })} />
            )
          ) : null}

          {step.name === "pin" ? (
            <PinStep key={step.member.id} member={step.member} onChecked={(pin, check) => setStep({ name: "actions", member: step.member, pin, check })} onBack={restart} />
          ) : null}

          {step.name === "actions" ? (
            <ActionStep member={step.member} pin={step.pin} check={step.check} onDone={(record) => setStep({ name: "done", member: step.member, record })} onBack={restart} />
          ) : null}

          {step.name === "done" ? (
            <div role="status" className="text-center">
              <span className="mx-auto mb-6 grid size-20 place-items-center rounded-full bg-success-wash text-success">
                <Check className="size-10" aria-hidden />
              </span>
              <StepHeading>
                {firstName(step.member)}, {actionInfo[step.record.action].done} at {timeOf(step.record.at)}
              </StepHeading>
              {step.record.action === "out" ? (
                <p className="mt-3 text-lg text-muted">You worked {formatMinutes(step.record.worked_minutes)}, not counting breaks.</p>
              ) : null}
              <Button size="xl" variant="outline" className="mt-8" onClick={restart}>
                Done
              </Button>
            </div>
          ) : null}

          {step.name === "names" ? (
            <div className="mt-8 text-center text-muted md:hidden">
              <SignOutButton onClick={() => setLeaving(true)} />
            </div>
          ) : null}
        </div>
      </main>

      <ConfirmDialog
        open={leaving}
        onOpenChange={setLeaving}
        title="Sign out the time clock?"
        description="Nobody can clock in on this device until someone signs in again with the time clock account's password."
        confirmLabel="Sign out"
        onConfirm={signOut}
      />
    </div>
  );
}

function SignOutButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="rounded-sm px-2 py-2 text-[13px] underline-offset-4 hover:underline">
      Sign out time clock
    </button>
  );
}

function StepHeading({ children }: { children: React.ReactNode }) {
  const ref = React.useRef<HTMLHeadingElement>(null);
  React.useEffect(() => ref.current?.focus({ preventScroll: true }), []);
  return (
    <h1 ref={ref} tabIndex={-1} className="font-serif text-3xl leading-tight text-espresso outline-none sm:text-4xl">
      {children}
    </h1>
  );
}

function NameList({ staff, onChoose }: { staff: BoardMember[]; onChoose: (member: BoardMember) => void }) {
  return (
    <>
      <StepHeading>Tap your name</StepHeading>
      <ul className="mt-6 grid gap-3 sm:grid-cols-2">
        {staff.map((member) => (
          <li key={member.id}>
            <button
              type="button"
              disabled={!member.has_pin}
              onClick={() => onChoose(member)}
              className="flex min-h-20 w-full items-center gap-4 rounded-md border border-line-strong bg-white px-4 py-3 text-left transition-colors enabled:hover:border-walnut-soft/60 enabled:hover:bg-sand enabled:active:bg-beige disabled:bg-transparent"
            >
              <span className={cn("grid size-11 shrink-0 place-items-center rounded-full text-sm font-semibold", member.has_pin ? "bg-espresso text-gold" : "bg-beige text-muted")} aria-hidden>
                {initials(member.name)}
              </span>
              <span className="min-w-0">
                <span className="block break-words text-lg font-medium leading-snug text-charcoal">{member.name}</span>
                <span className={cn("block text-sm", member.has_pin ? statusTone[member.status] : "text-muted")}>
                  {member.has_pin ? statusText[member.status] : "Ask the administrator for a PIN"}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

function PinStep({ member, onChecked, onBack }: { member: BoardMember; onChecked: (pin: string, check: ClockCheck) => void; onBack: () => void }) {
  const [pin, setPin] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [message, setMessage] = React.useState("");
  const [lockedUntil, setLockedUntil] = React.useState(0);
  const now = useNow(0).getTime();
  const lockedFor = Math.max(0, Math.ceil((lockedUntil - now) / 1000));
  const blocked = busy || lockedFor > 0;
  const mounted = React.useRef(true);
  React.useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  async function submit(full: string) {
    setBusy(true);
    setMessage("");
    try {
      const result = await checkPin(member.id, full);
      if (!mounted.current) return;
      if (result.ok) return onChecked(full, result);
      setPin("");
      if (result.reason === "locked") setLockedUntil(Date.now() + result.locked_seconds * 1000);
      else if (result.reason === "wrong_pin") setMessage(`That PIN is not right. ${result.tries_left} ${result.tries_left === 1 ? "try" : "tries"} left.`);
      else setMessage("You do not have a PIN yet. Ask the administrator to set one.");
    } catch (e) {
      if (!mounted.current) return;
      setPin("");
      setMessage(getErrorMessage(e));
    } finally {
      if (mounted.current) setBusy(false);
    }
  }

  function press(key: string) {
    if (blocked) return;
    if (key === "back") return setPin((p) => p.slice(0, -1));
    const next = pin + key;
    setPin(next);
    if (next.length === PIN_LENGTH) void submit(next);
  }

  // A keyboard works too, for a PC instead of a tablet.
  React.useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
      if (/^\d$/.test(event.key)) press(event.key);
      else if (event.key === "Backspace") press("back");
      else if (event.key === "Escape") onBack();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const minutes = Math.floor(lockedFor / 60);
  const wait = `${minutes ? `${minutes} min ` : ""}${lockedFor % 60} sec`;
  const keyClass =
    "grid h-16 place-items-center rounded-md border border-line-strong bg-white font-sans text-2xl font-medium text-charcoal transition-colors hover:bg-sand active:bg-beige disabled:opacity-40 sm:h-[4.5rem]";

  return (
    <div className="mx-auto max-w-sm">
      <Button variant="ghost" size="lg" className="-ml-4 mb-3" onClick={onBack}>
        <ArrowLeft aria-hidden />
        Not {firstName(member)}?
      </Button>
      <StepHeading>Hi {firstName(member)}, enter your PIN</StepHeading>
      <div className="mt-6 flex h-5 items-center gap-4">
        <div className="flex gap-4" role="img" aria-label={`${pin.length} of ${PIN_LENGTH} digits entered`}>
          {Array.from({ length: PIN_LENGTH }, (_, i) => (
            <span key={i} className={cn("size-5 rounded-full border-2", i < pin.length ? "border-espresso bg-espresso" : "border-walnut-soft/50")} />
          ))}
        </div>
        {busy ? <LoaderCircle className="size-5 animate-spin text-gold-deep" aria-label="Checking" /> : null}
      </div>
      <div className="mt-3 min-h-6 text-[15px] font-medium text-danger">
        <p role="alert">{lockedFor > 0 ? "Too many wrong tries." : message}</p>
        {lockedFor > 0 ? <p className="tnum">Try again in {wait}.</p> : null}
      </div>
      <div className="mt-3 grid grid-cols-3 gap-3">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((n) => (
          <button key={n} type="button" className={keyClass} disabled={blocked} onClick={() => press(n)}>
            {n}
          </button>
        ))}
        <button type="button" className={cn(keyClass, "col-start-2")} disabled={blocked} onClick={() => press("0")}>
          0
        </button>
        <button type="button" className={keyClass} disabled={blocked || !pin} onClick={() => press("back")} aria-label="Delete the last digit">
          <Delete className="size-6" aria-hidden />
        </button>
      </div>
    </div>
  );
}

function ActionStep({
  member,
  pin,
  check,
  onDone,
  onBack,
}: {
  member: BoardMember;
  pin: string;
  check: ClockCheck;
  onDone: (record: ClockRecord) => void;
  onBack: () => void;
}) {
  const [saving, setSaving] = React.useState<ClockAction | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const actions = nextActions[check.status];
  const name = firstName(member);

  async function choose(action: ClockAction) {
    setSaving(action);
    setError(null);
    try {
      const result = await recordClock(member.id, pin, action);
      if (result.ok) onDone(result);
      else setError("Your PIN was not accepted. Go back and enter it again.");
    } catch (e) {
      setError(getErrorMessage(e));
    } finally {
      setSaving(null);
    }
  }

  return (
    <div>
      <StepHeading>{check.status === "out" ? `Hi ${name}, ready to start?` : check.status === "break" ? `${name}, you are on break` : `${name}, you are working`}</StepHeading>
      <p className="mt-2 text-lg text-muted">
        {check.status === "out"
          ? "You are not clocked in."
          : check.status === "break"
            ? `Break started at ${timeOf(check.break_started)}.`
            : `Clocked in at ${timeOf(check.clock_in)}. ${formatMinutes(check.worked_minutes ?? 0)} worked so far.`}
      </p>
      <div className="mt-8 grid gap-3 sm:grid-cols-2">
        {actions.map((action) => {
          const { label, icon: Icon } = actionInfo[action];
          return (
            <Button
              key={action}
              variant={actions.length === 1 || action === "out" ? "primary" : "outline"}
              className={cn("h-24 gap-3 rounded-md text-xl [&_svg]:size-6", actions.length === 1 && "sm:col-span-2")}
              disabled={saving !== null}
              loading={saving === action}
              onClick={() => void choose(action)}
            >
              {saving === action ? null : <Icon aria-hidden />}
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
      <Button variant="ghost" size="lg" className="-ml-4 mt-4" onClick={onBack} disabled={saving !== null}>
        {error ? "Start again" : "Cancel"}
      </Button>
    </div>
  );
}
