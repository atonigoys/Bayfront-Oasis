import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as React from "react";
import { db, type Session } from "@/lib/db";
import { isBackendConfigured } from "@/lib/env";
import { qk } from "@/lib/query";
import type { Profile } from "@/types/domain";

/**
 * loading       working out who is here
 * signed_out    nobody is signed in
 * no_access     signed in, but no active staff profile (deactivated or never granted)
 * ready         signed in as active staff or administrator
 */
export type AuthStatus = "loading" | "signed_out" | "no_access" | "ready";

interface AuthContextValue {
  status: AuthStatus;
  session: Session | null;
  profile: Profile | null;
  isAdmin: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  /** Rejects with code "invalid_current_password" when `currentPassword` is wrong. */
  updatePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = React.createContext<AuthContextValue | null>(null);

async function fetchProfile(userId: string): Promise<Profile | null> {
  const { data, error } = await db.from("profiles").select("*").eq("id", userId).maybeSingle();
  if (error) throw error;
  return (data as Profile | null) ?? null;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [session, setSession] = React.useState<Session | null>(null);
  const [sessionLoaded, setSessionLoaded] = React.useState(!isBackendConfigured);

  React.useEffect(() => {
    if (!isBackendConfigured) return;
    let active = true;

    db.auth.getSession().then(({ data }) => {
      if (!active) return;
      setSession(data.session);
      setSessionLoaded(true);
    });

    // Keep this callback synchronous: it only records the session.
    const { data: listener } = db.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      setSessionLoaded(true);
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  const userId = session?.user.id ?? null;

  const profileQuery = useQuery({
    queryKey: qk.profile(userId ?? "none"),
    queryFn: () => fetchProfile(userId as string),
    enabled: Boolean(userId),
    staleTime: 60_000,
  });

  const profile = userId ? (profileQuery.data ?? null) : null;

  // Record activity once per sign-in, for the staff list.
  const seenFor = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (!profile?.is_active || seenFor.current === profile.id) return;
    seenFor.current = profile.id;
    // The request is only sent once something waits for it. A failure here must not get in anyone's way.
    db.from("profiles")
      .update({ last_seen_at: new Date().toISOString() })
      .eq("id", profile.id)
      .then(
        ({ error }: { error: unknown }) => {
          if (error) console.warn("The sign-in time could not be recorded.", error);
        },
        (error: unknown) => console.warn("The sign-in time could not be recorded.", error),
      );
  }, [profile]);

  let status: AuthStatus;
  if (!sessionLoaded) status = "loading";
  else if (!session) status = "signed_out";
  else if (profileQuery.isPending) status = "loading";
  else if (!profile || !profile.is_active) status = "no_access";
  else status = "ready";

  const value = React.useMemo<AuthContextValue>(
    () => ({
      status,
      session,
      profile,
      isAdmin: status === "ready" && profile?.role === "admin",
      async signIn(email, password) {
        const { error } = await db.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
      },
      async signOut() {
        await db.auth.signOut();
        // Nothing fetched for one person should be shown to the next.
        queryClient.clear();
      },
      async updatePassword(currentPassword, newPassword) {
        const { error } = await db.auth.changePassword(currentPassword, newPassword);
        if (error) throw error;
      },
      async refreshProfile() {
        if (userId) await queryClient.invalidateQueries({ queryKey: qk.profile(userId) });
      },
    }),
    [status, session, profile, queryClient, userId],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = React.useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>.");
  return ctx;
}

/** The signed-in staff member. Only call inside the dashboard, where a profile is guaranteed. */
export function useProfile(): Profile {
  const { profile } = useAuth();
  if (!profile) throw new Error("No staff profile is available here.");
  return profile;
}
