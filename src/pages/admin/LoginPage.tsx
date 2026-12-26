import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery } from "@tanstack/react-query";
import { Eye, EyeOff } from "lucide-react";
import * as React from "react";
import { useForm } from "react-hook-form";
import { Link, Navigate, useLocation, useNavigate } from "react-router";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { LoadingBlock } from "@/components/ui/display";
import { Field, FormError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/features/auth/AuthProvider";
import { AuthShell } from "@/features/auth/AuthShell";
import { isBackendConfigured } from "@/lib/env";
import { getErrorMessage } from "@/lib/errors";
import { db } from "@/lib/db";
import { toSignInId } from "@/lib/usernames";

const schema = z.object({
  username: z.string().trim().min(1, "Enter your username."),
  password: z.string().min(1, "Enter your password."),
});

type FormValues = z.infer<typeof schema>;

/** True until the first owner account has been created. */
export function useSetupRequired() {
  return useQuery({
    queryKey: ["setup-required"],
    queryFn: async () => {
      const { data, error } = await db.rpc("setup_required");
      if (error) throw error;
      return Boolean(data);
    },
    enabled: isBackendConfigured,
    staleTime: 0,
    retry: false,
  });
}

export function BackendNotConfigured() {
  return (
    <AuthShell title="Connect the database">
      <div className="space-y-4 text-sm leading-relaxed text-muted">
        <p>
          The dashboard keeps reservations, sales and website content in a Neon Postgres database. This copy of the
          site has not been connected to one yet.
        </p>
        <ol className="list-decimal space-y-2 pl-5 text-charcoal">
          <li>
            In the Neon Console, open the branch and enable Neon Auth and the Data API, then apply the migrations
            listed in <code className="text-[13px]">neon/README.md</code>.
          </li>
          <li>
            Put the branch's database URL in <code className="text-[13px]">.env.local</code> as{" "}
            <code className="text-[13px]">VITE_NEON_URL</code>, and the file function's address as{" "}
            <code className="text-[13px]">VITE_NEON_FUNCTION_URL</code>.
          </li>
          <li>Rebuild the site, then return here to create the owner account.</li>
        </ol>
        <p>The full steps are in the project README.</p>
      </div>
      <Button asChild variant="outline" className="mt-6 w-full">
        <Link to="/">Back to the website</Link>
      </Button>
    </AuthShell>
  );
}

export default function LoginPage() {
  const { status, signIn } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const setup = useSetupRequired();
  const [showPassword, setShowPassword] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);

  const from = (location.state as { from?: string } | null)?.from;
  const destination = from && from.startsWith("/admin") && !from.startsWith("/admin/login") ? from : "/admin";

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: { username: "", password: "" } });

  if (!isBackendConfigured) return <BackendNotConfigured />;
  if (status === "ready" || status === "no_access") return <Navigate to={destination} replace />;
  if (setup.isPending) return <LoadingBlock className="min-h-dvh" />;
  if (setup.data === true) return <Navigate to="/admin/setup" replace />;

  async function onSubmit(values: FormValues) {
    setFormError(null);
    try {
      await signIn(toSignInId(values.username), values.password);
      navigate(destination, { replace: true });
    } catch (e) {
      setFormError(getErrorMessage(e));
    }
  }

  return (
    <AuthShell title="Sign in" description="Staff and administrators of Bayfront Oasis.">
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <Field label="Username" error={errors.username?.message}>
          {(p) => (
            <Input
              {...p}
              type="text"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              autoFocus
              {...register("username")}
            />
          )}
        </Field>
        <Field label="Password" error={errors.password?.message}>
          {(p) => (
            <span className="relative block">
              <Input
                {...p}
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                className="pr-10"
                {...register("password")}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-1.5 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-sm text-muted hover:bg-sand hover:text-charcoal"
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
              </button>
            </span>
          )}
        </Field>
        <FormError message={formError} />
        <Button type="submit" size="lg" className="w-full" loading={isSubmitting}>
          Sign in
        </Button>
      </form>
      <p className="mt-6 text-[13px] leading-relaxed text-muted">
        Forgot your password? An administrator can set a new one for you from the Staff page.
      </p>
      <p className="mt-6 text-[13px]">
        <Link to="/" className="text-gold-deep underline-offset-4 hover:underline">
          Back to the website
        </Link>
      </p>
    </AuthShell>
  );
}
