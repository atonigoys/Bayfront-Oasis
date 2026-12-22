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
import { invokeFunction } from "@/features/staff/functions";
import { isBackendConfigured } from "@/lib/env";
import { getErrorMessage } from "@/lib/errors";
import { PASSWORD_HINT, passwordRule } from "@/lib/passwords";
import { BackendNotConfigured, useSetupRequired } from "./LoginPage";

const schema = z
  .object({
    full_name: z.string().trim().min(2, "Enter your name.").max(120),
    email: z.string().trim().min(1, "Enter your email address.").email("Enter a valid email address."),
    password: passwordRule,
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "The passwords do not match." });

type FormValues = z.infer<typeof schema>;

/** One-time creation of the owner (first administrator) account. Closed for good once it exists. */
export default function SetupPage() {
  const { signIn, status } = useAuth();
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
    defaultValues: { full_name: "", email: "", password: "", confirm: "" },
  });

  if (!isBackendConfigured) return <BackendNotConfigured />;
  if (status === "ready") return <Navigate to="/admin" replace />;
  if (setup.isPending) return <LoadingBlock className="min-h-dvh" />;
  if (setup.data === false) return <Navigate to="/admin/login" replace />;

  async function onSubmit(values: FormValues) {
    setFormError(null);
    try {
      await invokeFunction("setup-owner", {
        full_name: values.full_name,
        email: values.email,
        password: values.password,
      });
      await queryClient.invalidateQueries({ queryKey: ["setup-required"] });
      await signIn(values.email, values.password);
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
        <Field label="Email" error={errors.email?.message} hint="You will sign in with this address.">
          {(p) => <Input {...p} type="email" autoComplete="username" {...register("email")} />}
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
