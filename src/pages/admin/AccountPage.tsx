import * as React from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/admin/PageHeader";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader, DescriptionItem, DescriptionList } from "@/components/ui/display";
import { Field, FormError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useAuth, useProfile } from "@/features/auth/AuthProvider";
import { SaveBar, TextField, UnsavedChangesGuard, useDraft, useUnsavedFlag } from "@/features/cms/forms";
import { passwordProblem, updateProfile } from "@/features/staff/api";
import { roleLabels } from "@/lib/constants";
import { formatDate, instantToISODate } from "@/lib/dates";
import { db } from "@/lib/db";
import { getErrorMessage } from "@/lib/errors";
import { PASSWORD_HINT } from "@/lib/passwords";
import { displayUsername } from "@/lib/usernames";

function NameForm() {
  const profile = useProfile();
  const { refreshProfile } = useAuth();
  const form = useDraft(profile.full_name);
  useUnsavedFlag(form.dirty);
  const [nameError, setNameError] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const name = form.draft.trim();
    const problem = name.length < 2 ? "Enter your name." : name.length > 120 ? "Keep your name under 120 characters." : null;
    setNameError(problem);
    if (problem) return;
    setSaving(true);
    setError(null);
    try {
      await updateProfile(profile.id, { full_name: name });
      await refreshProfile();
      form.setDraft(name);
      toast.success("Your name was saved.");
    } catch (e) {
      setError(getErrorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader title="Your details" description="Your name appears on the records you create and in the audit log." />
      <CardBody>
        <form onSubmit={submit} noValidate className="space-y-5">
          <TextField
            label="Name"
            value={form.draft}
            onChange={(value) => form.setDraft(value)}
            error={nameError}
            maxLength={120}
            autoComplete="name"
            className="max-w-md"
          />
          <DescriptionList>
            <DescriptionItem label="Username">{displayUsername(profile.email)}</DescriptionItem>
            <DescriptionItem label="Role">{roleLabels[profile.role]}</DescriptionItem>
            <DescriptionItem label="Account created">{formatDate(instantToISODate(profile.created_at))}</DescriptionItem>
          </DescriptionList>
          <p className="text-[13px] leading-snug text-muted">
            Your username cannot be changed. Your role can only be changed by an administrator.
          </p>
          <SaveBar
            dirty={form.dirty}
            saving={saving}
            error={error}
            onDiscard={() => {
              form.reset();
              setNameError(null);
              setError(null);
            }}
          />
        </form>
      </CardBody>
    </Card>
  );
}

interface PasswordDraft {
  current: string;
  next: string;
  confirm: string;
}

const emptyPasswords: PasswordDraft = { current: "", next: "", confirm: "" };

function PasswordInput({
  label,
  value,
  onChange,
  error,
  hint,
  autoComplete,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  hint?: string;
  autoComplete: string;
}) {
  return (
    <Field label={label} error={error} hint={hint}>
      {(p) => (
        <Input
          {...p}
          type="password"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete={autoComplete}
          maxLength={72}
        />
      )}
    </Field>
  );
}

function PasswordForm() {
  const profile = useProfile();
  const { updatePassword } = useAuth();
  const [draft, setDraft] = React.useState<PasswordDraft>(emptyPasswords);
  const [errors, setErrors] = React.useState<Partial<Record<keyof PasswordDraft, string>>>({});
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const dirty = draft.current !== "" || draft.next !== "" || draft.confirm !== "";
  useUnsavedFlag(dirty);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const found: Partial<Record<keyof PasswordDraft, string>> = {};
    if (draft.current === "") found.current = "Enter your current password.";
    const problem = passwordProblem(draft.next);
    if (problem) found.next = problem;
    else if (draft.next === draft.current) found.next = "Choose a password different from your current one.";
    if (draft.confirm !== draft.next) found.confirm = "The passwords do not match.";
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setSaving(true);
    setError(null);
    try {
      await updatePassword(draft.current, draft.next);
      setDraft(emptyPasswords);
      toast.success("Your password was changed. Use the new one next time you sign in.");
    } catch (e) {
      if ((e as { code?: string })?.code === "invalid_current_password") {
        setErrors({ current: "That is not your current password." });
        return;
      }
      setError(getErrorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader
        title="Change password"
        description="If an administrator gave you a starting password, replace it here with one only you know."
      />
      <CardBody>
        <form onSubmit={submit} noValidate className="max-w-md space-y-4">
          {/* Lets password managers pair the new password with this account. */}
          <input type="text" name="username" value={displayUsername(profile.email)} autoComplete="username" readOnly hidden />
          <PasswordInput
            label="Current password"
            value={draft.current}
            onChange={(current) => setDraft((d) => ({ ...d, current }))}
            error={errors.current}
            autoComplete="current-password"
          />
          <PasswordInput
            label="New password"
            value={draft.next}
            onChange={(next) => setDraft((d) => ({ ...d, next }))}
            error={errors.next}
            hint={PASSWORD_HINT}
            autoComplete="new-password"
          />
          <PasswordInput
            label="Confirm new password"
            value={draft.confirm}
            onChange={(confirm) => setDraft((d) => ({ ...d, confirm }))}
            error={errors.confirm}
            autoComplete="new-password"
          />
          <SaveBar
            dirty={dirty}
            saving={saving}
            error={error}
            saveLabel="Change password"
            onDiscard={() => {
              setDraft(emptyPasswords);
              setErrors({});
              setError(null);
            }}
          />
        </form>
      </CardBody>
    </Card>
  );
}

function OtherDevices() {
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function signOutOthers() {
    setBusy(true);
    setError(null);
    const result = await db.auth.signOutOtherDevices();
    setBusy(false);
    if (result.error) setError(getErrorMessage(result.error));
    else toast.success("Your other devices were signed out.");
  }

  return (
    <Card>
      <CardHeader
        title="Other devices"
        description="Signs this account out everywhere else, such as a computer you no longer use. You stay signed in here. A page that is already open may take several minutes to notice."
      />
      <CardBody className="space-y-4">
        <FormError message={error} />
        <Button variant="outline" loading={busy} onClick={() => void signOutOthers()}>
          Sign out other devices
        </Button>
      </CardBody>
    </Card>
  );
}

export default function AccountPage() {
  return (
    <UnsavedChangesGuard>
      <PageHeader title="Your account" description="Your name and password for signing in to the dashboard." />
      <div className="max-w-3xl space-y-6">
        <NameForm />
        <PasswordForm />
        <OtherDevices />
      </div>
    </UnsavedChangesGuard>
  );
}
