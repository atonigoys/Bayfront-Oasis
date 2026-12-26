import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import * as React from "react";
import { useForm } from "react-hook-form";
import { Navigate, useNavigate } from "react-router";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { LoadingBlock } from "@/components/ui/display";
import { Field, FormError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/features/auth/AuthProvider";
import { AuthShell } from "@/features/auth/AuthShell";
import { db } from "@/lib/db";
import { isBackendConfigured } from "@/lib/env";
import { getErrorMessage } from "@/lib/errors";
import { PASSWORD_HINT, passwordRule } from "@/lib/passwords";
import { toSignInId, USERNAME_HINT, usernameProblem } from "@/lib/usernames";
import { BackendNotConfigured, useSetupRequired } from "./LoginPage";

const schema = z
  .object({
    full_name: z.string().trim().min(2, "Enter your name.").max(120),
    username: z.string().superRefine((value, ctx) => {
      const problem = usernameProblem(value);
      if (problem) ctx.addIssue({ code: "custom", message: problem });
    }),
    password: passwordRule,
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "The passwords do not match." });

type FormValues = z.infer<typeof schema>;

/** One-time creation of the owner (first administrator) account. Closed for good once it exists. */
export default function SetupPage() {
  const { signIn, signOut, refreshProfile, status } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const setup = useSetupRequired();
  const [formError, setFormError] = React.useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { full_name: "", username: "", password: "", confirm: "" },
  });

  if (!isBackendConfigured) return <BackendNotConfigured />;
  if (status === "ready") return <Navigate to="/admin" replace />;
  if (setup.isPending) return <LoadingBlock className="min-h-dvh" />;
  if (setup.data === false) return <Navigate to="/admin/login" replace />;

  async function onSubmit(values: FormValues) {
    setFormError(null);
    const signInId = toSignInId(values.username);
    try {
      // 1. The sign-in (Neon Auth). If it already exists from an earlier attempt, sign in with it instead.
      const created = await db.auth.signUp({ email: signInId, password: values.password, name: values.full_name });
      if (created.error) {
        if (!/already exists/i.test(created.error.message)) throw created.error;
        await signIn(signInId, values.password);
      }
      // 2. The owner profile. The database allows this only while no account exists.
      const { data: claimed, error } = await db.rpc("claim_ownership", { p_full_name: values.full_name });
      if (error) throw error;
      if (!claimed) {
        await signOut();
        throw new Error("Setup has already been completed. Sign in instead.");
      }
      await queryClient.invalidateQueries({ queryKey: ["setup-required"] });
      await refreshProfile();
      navigate("/admin", { replace: true });
    } catch (e) {
      setFormError(getErrorMessage(e));
    }
  }

  return (
    <AuthShell
      title="Create the owner account"
      description="This is the first administrator of the Bayfront Oasis dashboard. It can be created once; more staff are added from inside the dashboard."
    >
      {setup.isError ? (
        <FormError message={`The database could not be reached: ${getErrorMessage(setup.error)}`} />
      ) : null}
      <form onSubmit={handleSubmit(onSubmit)} className="mt-4 space-y-4" noValidate>
        <Field label="Your name" error={errors.full_name?.message}>
          {(p) => <Input {...p} autoComplete="name" autoFocus {...register("full_name")} />}
        </Field>
        <Field label="Username" error={errors.username?.message} hint={USERNAME_HINT}>
          {(p) => (
            <Input
              {...p}
              type="text"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={30}
              {...register("username")}
            />
          )}
        </Field>
        <Field label="Password" error={errors.password?.message} hint={PASSWORD_HINT}>
          {(p) => <Input {...p} type="password" autoComplete="new-password" {...register("password")} />}
        </Field>
        <Field label="Confirm password" error={errors.confirm?.message}>
          {(p) => <Input {...p} type="password" autoComplete="new-password" {...register("confirm")} />}
        </Field>
        <FormError message={formError} />
        <Button type="submit" size="lg" className="w-full" loading={isSubmitting}>
          Create account and sign in
        </Button>
      </form>
    </AuthShell>
  );
}
