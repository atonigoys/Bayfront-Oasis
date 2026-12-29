import { LockKeyhole } from "lucide-react";
import * as React from "react";
import { Link, Navigate, Outlet, useLocation } from "react-router";
import { Button } from "@/components/ui/button";
import { LoadingBlock } from "@/components/ui/display";
import { isBackendConfigured } from "@/lib/env";
import { useAuth } from "./AuthProvider";
import { AuthShell } from "./AuthShell";
import { displayUsername } from "@/lib/usernames";

/** Shown instead of the sign-in page when the server cannot be reached: the person may well still be signed in. */
export function ServerUnreachable() {
  const { retry } = useAuth();
  const [busy, setBusy] = React.useState(false);

  async function tryAgain() {
    setBusy(true);
    try {
      await retry();
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell title="Could not reach the server">
      <p role="alert" className="text-sm leading-relaxed text-muted">
        Your sign-in could not be checked, so this page cannot open yet. You have not been signed out. Check the internet
        connection, then try again.
      </p>
      <Button className="mt-6 w-full" loading={busy} onClick={() => void tryAgain()}>
        Try again
      </Button>
      <Button asChild className="mt-2 w-full" variant="outline">
        <Link to="/admin/login">Go to the sign-in page</Link>
      </Button>
    </AuthShell>
  );
}

/** Lets active staff through; everyone else is sent to sign in or told why they cannot enter. */
export function RequireStaff() {
  const { status, signOut, session, profile } = useAuth();
  const location = useLocation();

  if (!isBackendConfigured) return <Navigate to="/admin/login" replace />;
  if (status === "loading") return <LoadingBlock className="min-h-dvh" label="Opening the dashboard" />;
  if (status === "unreachable") return <ServerUnreachable />;
  if (status === "signed_out") {
    return <Navigate to="/admin/login" replace state={{ from: location.pathname + location.search }} />;
  }
  if (status === "no_access") {
    return (
      <AuthShell title="No access to the dashboard">
        <p className="text-sm leading-relaxed text-muted">
          <span className="font-medium text-charcoal">{displayUsername(session?.user.email)}</span> is signed in, but this account does
          not have dashboard access. It may have been deactivated. Ask an administrator to restore it.
        </p>
        <Button className="mt-6 w-full" variant="outline" onClick={() => void signOut()}>
          Sign out
        </Button>
      </AuthShell>
    );
  }
  if (profile?.is_time_clock) return <Navigate to="/time-clock" replace />;
  return <Outlet />;
}

/** Wraps the finance and administration sections. Staff see an explanation instead of the page. */
export function RequireAdmin({ children }: { children?: React.ReactNode }) {
  const { isAdmin } = useAuth();
  if (!isAdmin) {
    return (
      <div className="mx-auto max-w-md px-6 py-20 text-center">
        <LockKeyhole className="mx-auto size-6 text-muted" aria-hidden />
        <h1 className="mt-4 font-serif text-2xl text-espresso">Administrators only</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          Finances, staff, website content and settings are limited to administrator accounts. Ask an administrator if
          you need something from this section.
        </p>
      </div>
    );
  }
  return <>{children ?? <Outlet />}</>;
}
