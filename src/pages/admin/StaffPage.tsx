import { Copy, Ellipsis, KeyRound, Pencil, Plus, UserCheck, UserX } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/admin/PageHeader";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader } from "@/components/ui/dialog";
import {
  Badge,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  ErrorState,
  Table,
  TableSkeleton,
  TD,
  TH,
  THead,
  TR,
} from "@/components/ui/display";
import { Field, FormError } from "@/components/ui/field";
import { Input, Select } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Tooltip,
} from "@/components/ui/menus";
import { useAuth } from "@/features/auth/AuthProvider";
import { TextField } from "@/features/cms/forms";
import {
  copyText,
  generatePassword,
  invalidateStaff,
  passwordProblem,
  updateProfile,
  useRoles,
  useStaff,
} from "@/features/staff/api";
import { createStaffAccount, resetStaffPassword } from "@/features/staff/functions";
import { roleLabels } from "@/lib/constants";
import { formatDateTime, timeAgo } from "@/lib/dates";
import { getErrorMessage } from "@/lib/errors";
import type { Profile, UserRole } from "@/types/domain";
import { PASSWORD_HINT } from "@/lib/passwords";
import { displayUsername, normalizeUsername, toSignInId, USERNAME_HINT, usernameProblem } from "@/lib/usernames";

// ---------------------------------------------------------------------------
// Password field with "generate" and "copy"
// ---------------------------------------------------------------------------

function PasswordField({
  label,
  value,
  onChange,
  error,
  hint,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string | null;
  hint?: React.ReactNode;
}) {
  async function copy() {
    if (!value) return;
    if (await copyText(value)) toast.success("Password copied.");
    else toast.error("The browser did not allow copying. Select the password and copy it by hand.");
  }

  return (
    <Field label={label} error={error} hint={hint}>
      {(p) => (
        <div className="flex flex-wrap gap-2">
          <Input
            {...p}
            type="text"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            autoComplete="new-password"
            spellCheck={false}
            autoCapitalize="off"
            maxLength={72}
            className="tnum min-w-0 flex-1 font-mono"
          />
          <Button variant="outline" onClick={() => onChange(generatePassword())}>
            Generate
          </Button>
          <Tooltip label="Copy password">
            <Button variant="outline" size="icon" onClick={() => void copy()} disabled={!value} aria-label="Copy password">
              <Copy aria-hidden />
            </Button>
          </Tooltip>
        </div>
      )}
    </Field>
  );
}

/** The sign-in details to pass on, shown once after they are set. */
function CredentialsNote({ username, password }: { username: string; password: string }) {
  async function copyBoth() {
    const ok = await copyText(`Username: ${username}\nPassword: ${password}`);
    if (ok) toast.success("Sign-in details copied.");
    else toast.error("The browser did not allow copying. Select the details and copy them by hand.");
  }
  return (
    <div className="space-y-4">
      <dl className="grid gap-3 rounded-sm border border-line bg-ivory px-4 py-3 text-sm">
        <div>
          <dt className="text-xs text-muted">Username</dt>
          <dd className="break-all text-charcoal">{username}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Password</dt>
          <dd className="tnum break-all font-mono text-charcoal">{password}</dd>
        </div>
      </dl>
      <Button variant="outline" size="sm" onClick={() => void copyBoth()}>
        <Copy aria-hidden />
        Copy sign-in details
      </Button>
      <p className="text-[13px] leading-relaxed text-muted">
        Pass these on in person or through a private message. The password is not shown again. Ask them to choose
        their own password on their Account page after they first sign in.
      </p>
    </div>
  );
}

/** What an account is for: a role, or the shared time clock tablet. */
type AccountKind = UserRole | "time_clock";
const kindOf = (member: Profile): AccountKind => (member.is_time_clock ? "time_clock" : member.role);
const kindLabels: Record<AccountKind, string> = { ...roleLabels, time_clock: "Time clock" };

function RoleSelect({
  value,
  onChange,
  disabled,
  hint,
  withTablet,
}: {
  value: AccountKind;
  onChange: (role: AccountKind) => void;
  disabled?: boolean;
  /** The tablet can only be chosen when an account is created. */
  withTablet?: boolean;
  hint?: React.ReactNode;
}) {
  return (
    <Field label="Role" hint={hint}>
      {(p) => (
        <Select {...p} value={value} onChange={(e) => onChange(e.target.value as AccountKind)} disabled={disabled}>
          <option value="staff">{roleLabels.staff}</option>
          <option value="admin">{roleLabels.admin}</option>
          {withTablet ? <option value="time_clock">{kindLabels.time_clock}</option> : null}
        </Select>
      )}
    </Field>
  );
}

// ---------------------------------------------------------------------------
// Add a staff member
// ---------------------------------------------------------------------------

interface NewStaffDraft {
  full_name: string;
  username: string;
  role: AccountKind;
  password: string;
}

const emptyNewStaff = (): NewStaffDraft => ({ full_name: "", username: "", role: "staff", password: "" });

function AddStaffDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [draft, setDraft] = React.useState<NewStaffDraft>(emptyNewStaff);
  const [errors, setErrors] = React.useState<Partial<Record<keyof NewStaffDraft, string>>>({});
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [created, setCreated] = React.useState<{ username: string; password: string; name: string } | null>(null);

  React.useEffect(() => {
    if (open) {
      setDraft(emptyNewStaff());
      setErrors({});
      setError(null);
      setCreated(null);
    }
  }, [open]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const name = draft.full_name.trim();
    const username = normalizeUsername(draft.username);
    const found: Partial<Record<keyof NewStaffDraft, string>> = {};
    if (name.length < 2) found.full_name = "Enter their full name.";
    else if (name.length > 120) found.full_name = "Keep the name under 120 characters.";
    const nameProblem = usernameProblem(username);
    if (nameProblem) found.username = nameProblem;
    const problem = passwordProblem(draft.password);
    if (problem) found.password = problem;
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setSaving(true);
    setError(null);
    try {
      await createStaffAccount({ email: toSignInId(username), full_name: name, role: draft.role, password: draft.password });
      await invalidateStaff();
      setCreated({ username, password: draft.password, name });
      toast.success(`Account created for ${name}.`);
    } catch (e) {
      setError(getErrorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => (saving ? undefined : onOpenChange(next))}>
      <DialogContent size="md">
        {created ? (
          <>
            <DialogHeader title="Account created" description={`${created.name} can now sign in.`} />
            <DialogBody>
              <CredentialsNote username={created.username} password={created.password} />
            </DialogBody>
            <DialogFooter>
              <Button onClick={() => onOpenChange(false)}>Done</Button>
            </DialogFooter>
          </>
        ) : (
          <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
            <DialogHeader
              title="Add a staff member"
              description="They sign in to the dashboard with this username and the password you set here."
            />
            <DialogBody className="space-y-4">
              <TextField
                label="Full name"
                value={draft.full_name}
                onChange={(full_name) => setDraft((d) => ({ ...d, full_name }))}
                error={errors.full_name}
                maxLength={120}
                autoComplete="off"
              />
              <TextField
                label="Username"
                value={draft.username}
                onChange={(username) => setDraft((d) => ({ ...d, username }))}
                error={errors.username}
                maxLength={30}
                hint={`${USERNAME_HINT} It cannot be changed later.`}
                autoComplete="off"
              />
              <RoleSelect
                withTablet
                value={draft.role}
                onChange={(role) => setDraft((d) => ({ ...d, role }))}
                hint={draft.role === "time_clock" ? "For the shared laptop or tablet. It opens the time clock and nothing else." : undefined}
              />
              <PasswordField
                label="Starting password"
                value={draft.password}
                onChange={(password) => setDraft((d) => ({ ...d, password }))}
                error={errors.password}
                hint={`${PASSWORD_HINT} They should change it after signing in.`}
              />
              <FormError message={error} />
            </DialogBody>
            <DialogFooter>
              <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
                Cancel
              </Button>
              <Button type="submit" loading={saving}>
                Create account
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Edit name and role
// ---------------------------------------------------------------------------

function EditStaffDialog({
  member,
  isSelf,
  isLastAdmin,
  onOpenChange,
}: {
  member: Profile | null;
  isSelf: boolean;
  isLastAdmin: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { refreshProfile } = useAuth();
  const [name, setName] = React.useState("");
  const [role, setRole] = React.useState<AccountKind>("staff");
  const [nameError, setNameError] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (member) {
      setName(member.full_name);
      setRole(kindOf(member));
      setNameError(null);
      setError(null);
    }
  }, [member]);

  const isTablet = member?.is_time_clock === true;
  const roleLocked = isSelf || isLastAdmin || isTablet;
  const changed = member ? name.trim() !== member.full_name || role !== kindOf(member) : false;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!member) return;
    const trimmed = name.trim();
    const problem =
      trimmed.length < 2 ? "Enter their full name." : trimmed.length > 120 ? "Keep the name under 120 characters." : null;
    setNameError(problem);
    if (problem) return;

    setSaving(true);
    setError(null);
    try {
      await updateProfile(member.id, roleLocked ? { full_name: trimmed } : { full_name: trimmed, role: role as UserRole });
      if (isSelf) await refreshProfile();
      toast.success("Staff member updated.");
      onOpenChange(false);
    } catch (e) {
      setError(getErrorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={member !== null} onOpenChange={(next) => (saving ? undefined : onOpenChange(next))}>
      <DialogContent size="sm">
        <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
          <DialogHeader title="Edit staff member" description={member ? displayUsername(member.email) : undefined} />
          <DialogBody className="space-y-4">
            <TextField label="Full name" value={name} onChange={setName} error={nameError} maxLength={120} autoComplete="off" />
            <RoleSelect
              value={role}
              onChange={setRole}
              withTablet={isTablet}
              disabled={roleLocked}
              hint={
                isSelf
                  ? "You cannot change your own role. Another administrator can."
                  : isLastAdmin
                    ? "This is the only active administrator. Make someone else an administrator first."
                    : isTablet
                      ? "The time clock account cannot be changed into a staff account."
                      : undefined
              }
            />
            <FormError message={error} />
          </DialogBody>
          <DialogFooter>
            <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" loading={saving} disabled={!changed}>
              Save changes
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Reset password
// ---------------------------------------------------------------------------

function ResetPasswordDialog({ member, onOpenChange }: { member: Profile | null; onOpenChange: (open: boolean) => void }) {
  const [password, setPassword] = React.useState("");
  const [passwordError, setPasswordError] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [done, setDone] = React.useState(false);

  React.useEffect(() => {
    if (member) {
      setPassword(generatePassword());
      setPasswordError(null);
      setError(null);
      setDone(false);
    }
  }, [member]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!member) return;
    const problem = passwordProblem(password);
    setPasswordError(problem);
    if (problem) return;
    setSaving(true);
    setError(null);
    try {
      await resetStaffPassword(member.id, password);
      setDone(true);
      toast.success(`New password set for ${member.full_name}.`);
    } catch (e) {
      setError(getErrorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={member !== null} onOpenChange={(next) => (saving ? undefined : onOpenChange(next))}>
      <DialogContent size="md">
        {done && member ? (
          <>
            <DialogHeader title="Password reset" description={`${member.full_name} can now sign in with this password.`} />
            <DialogBody>
              <CredentialsNote username={displayUsername(member.email)} password={password} />
            </DialogBody>
            <DialogFooter>
              <Button onClick={() => onOpenChange(false)}>Done</Button>
            </DialogFooter>
          </>
        ) : (
          <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
            <DialogHeader
              title="Reset password"
              description={
                member
                  ? `Set a new password for ${member.full_name}. Their current password stops working straight away.`
                  : undefined
              }
            />
            <DialogBody className="space-y-4">
              <PasswordField
                label="New password"
                value={password}
                onChange={setPassword}
                error={passwordError}
                hint={PASSWORD_HINT}
              />
              <FormError message={error} />
            </DialogBody>
            <DialogFooter>
              <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
                Cancel
              </Button>
              <Button type="submit" loading={saving}>
                Set new password
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

function RolesCard() {
  const roles = useRoles();
  return (
    <Card>
      <CardHeader title="What each role can do" />
      <CardBody>
        {roles.isPending ? (
          <TableSkeleton rows={2} columns={2} />
        ) : roles.isError ? (
          <ErrorState title="The roles could not be loaded" error={roles.error} onRetry={() => void roles.refetch()} />
        ) : roles.data.length === 0 ? (
          <p className="text-sm text-muted">No roles are defined.</p>
        ) : (
          <dl className="space-y-3">
            {roles.data.map((role) => (
              <div key={role.key} className="grid gap-0.5 sm:grid-cols-[9rem_minmax(0,1fr)] sm:gap-4">
                <dt className="text-sm font-medium text-charcoal">{role.name}</dt>
                <dd className="text-sm leading-relaxed text-muted">{role.description}</dd>
              </div>
            ))}
          </dl>
        )}
      </CardBody>
    </Card>
  );
}

export default function StaffPage() {
  const { profile } = useAuth();
  const staff = useStaff();
  const [adding, setAdding] = React.useState(false);
  const [editing, setEditing] = React.useState<Profile | null>(null);
  const [resetting, setResetting] = React.useState<Profile | null>(null);
  const [toggling, setToggling] = React.useState<Profile | null>(null);

  const members = staff.data ?? [];
  const activeAdmins = members.filter((m) => m.role === "admin" && m.is_active).length;
  const isLastAdmin = (m: Profile) => m.role === "admin" && m.is_active && activeAdmins <= 1;

  async function toggleAccess(member: Profile) {
    await updateProfile(member.id, { is_active: !member.is_active });
    toast.success(
      member.is_active ? `${member.full_name} can no longer sign in.` : `${member.full_name} can sign in again.`,
    );
  }

  return (
    <>
      <PageHeader
        title="Staff"
        description="Everyone who can sign in to the dashboard, and what they are allowed to do."
        actions={
          <Button onClick={() => setAdding(true)}>
            <Plus aria-hidden />
            Add staff member
          </Button>
        }
      />

      <div className="space-y-6">
        <Card>
          {staff.isPending ? (
            <TableSkeleton rows={4} columns={5} />
          ) : staff.isError ? (
            <ErrorState title="The staff list could not be loaded" error={staff.error} onRetry={() => void staff.refetch()} />
          ) : members.length === 0 ? (
            <EmptyState
              title="No staff accounts yet"
              description="Add the people who take reservations, record sales or manage the website."
              action={<Button onClick={() => setAdding(true)}>Add staff member</Button>}
            />
          ) : (
            <Table>
              <THead>
                <tr>
                  <TH>Name</TH>
                  <TH>Username</TH>
                  <TH>Role</TH>
                  <TH>Access</TH>
                  <TH>Last signed in</TH>
                  <TH>
                    <span className="sr-only">Actions</span>
                  </TH>
                </tr>
              </THead>
              <tbody>
                {members.map((member) => {
                  const isSelf = member.id === profile?.id;
                  const lastAdmin = isLastAdmin(member);
                  return (
                    <TR key={member.id}>
                      <TD className="font-medium">
                        <span className={member.is_active ? "text-charcoal" : "text-muted"}>
                          {member.full_name || "Name not set"}
                        </span>
                        {isSelf ? (
                          <Badge tone="outline" className="ml-2">
                            You
                          </Badge>
                        ) : null}
                      </TD>
                      <TD className="break-all text-muted">{displayUsername(member.email)}</TD>
                      <TD>{kindLabels[kindOf(member)]}</TD>
                      <TD>
                        {member.is_active ? (
                          <Badge tone="success" dot>
                            Active
                          </Badge>
                        ) : (
                          <Badge tone="neutral">Deactivated</Badge>
                        )}
                      </TD>
                      <TD className="whitespace-nowrap text-muted">
                        {member.last_seen_at ? (
                          <time dateTime={member.last_seen_at} title={formatDateTime(member.last_seen_at)}>
                            {timeAgo(member.last_seen_at)}
                          </time>
                        ) : (
                          "Never"
                        )}
                      </TD>
                      <TD className="w-12 text-right">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${member.full_name || displayUsername(member.email)}`}>
                              <Ellipsis aria-hidden />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent>
                            <DropdownMenuItem onSelect={() => setEditing(member)}>
                              <Pencil aria-hidden />
                              Edit name and role
                            </DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => setResetting(member)} disabled={!member.is_active}>
                              <KeyRound aria-hidden />
                              Reset password
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            {member.is_active ? (
                              <DropdownMenuItem
                                tone="danger"
                                onSelect={() => setToggling(member)}
                                disabled={isSelf || lastAdmin}
                              >
                                <UserX aria-hidden />
                                {isSelf
                                  ? "You cannot deactivate yourself"
                                  : lastAdmin
                                    ? "Only administrator: cannot deactivate"
                                    : "Deactivate"}
                              </DropdownMenuItem>
                            ) : (
                              <DropdownMenuItem onSelect={() => setToggling(member)}>
                                <UserCheck aria-hidden />
                                Reactivate
                              </DropdownMenuItem>
                            )}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TD>
                    </TR>
                  );
                })}
              </tbody>
            </Table>
          )}
        </Card>

        <RolesCard />
      </div>

      <AddStaffDialog open={adding} onOpenChange={setAdding} />
      <EditStaffDialog
        member={editing}
        isSelf={editing?.id === profile?.id}
        isLastAdmin={editing ? isLastAdmin(editing) : false}
        onOpenChange={(open) => (open ? undefined : setEditing(null))}
      />
      <ResetPasswordDialog member={resetting} onOpenChange={(open) => (open ? undefined : setResetting(null))} />
      <ConfirmDialog
        open={toggling !== null}
        onOpenChange={(open) => (open ? undefined : setToggling(null))}
        title={toggling?.is_active ? `Deactivate ${toggling.full_name}?` : `Reactivate ${toggling?.full_name ?? ""}?`}
        description={
          toggling?.is_active
            ? "They will no longer be able to sign in or open the dashboard. Their past records keep their name. You can reactivate the account at any time."
            : "They will be able to sign in again with their existing password."
        }
        confirmLabel={toggling?.is_active ? "Deactivate" : "Reactivate"}
        tone={toggling?.is_active ? "danger" : "default"}
        onConfirm={() => (toggling ? toggleAccess(toggling) : undefined)}
      />
    </>
  );
}
