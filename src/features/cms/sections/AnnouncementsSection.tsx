import { useMutation } from "@tanstack/react-query";
import { CalendarClock, CircleCheck, CircleSlash, EyeOff, Pencil, Plus, Trash2 } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader } from "@/components/ui/dialog";
import { Badge, Card, EmptyState, ErrorState, LoadingBlock } from "@/components/ui/display";
import { FormError } from "@/components/ui/field";
import { Switch, SwitchRow, Tooltip } from "@/components/ui/menus";
import { useAnnouncements } from "@/features/content/api";
import { formatDate, isISODate, todayInManila } from "@/lib/dates";
import { getErrorMessage } from "@/lib/errors";
import type { Announcement } from "@/types/domain";
import {
  type AnnouncementInput,
  type AnnouncementState,
  announcementState,
  createAnnouncement,
  deleteAnnouncement,
  setAnnouncementPublished,
  updateAnnouncement,
} from "../api";
import { collectErrors, rules, SectionHeading, TextAreaField, TextField } from "../forms";

const emptyInput: AnnouncementInput = {
  title: "",
  body: "",
  link_url: "",
  link_label: "",
  starts_on: "",
  ends_on: "",
  is_published: true,
};

function StateBadge({ announcement, today }: { announcement: Announcement; today: string }) {
  const state: AnnouncementState = announcementState(announcement, today);
  switch (state) {
    case "live":
      return (
        <Badge tone="success">
          <CircleCheck className="size-3.5" aria-hidden />
          Live now
        </Badge>
      );
    case "scheduled":
      return (
        <Badge tone="info">
          <CalendarClock className="size-3.5" aria-hidden />
          Scheduled
        </Badge>
      );
    case "ended":
      return (
        <Badge tone="neutral">
          <CircleSlash className="size-3.5" aria-hidden />
          Ended
        </Badge>
      );
    case "unpublished":
      return (
        <Badge tone="outline">
          <EyeOff className="size-3.5" aria-hidden />
          Unpublished
        </Badge>
      );
  }
}

function describeDates(announcement: Announcement): string {
  const { starts_on: from, ends_on: to } = announcement;
  if (from && to) return `Shown ${formatDate(from)} to ${formatDate(to)}`;
  if (from) return `Shown from ${formatDate(from)}, no end date`;
  if (to) return `Shown until ${formatDate(to)}`;
  return "No dates set: shown for as long as it is published";
}

type AnnouncementErrors = Partial<Record<"title" | "body" | "link_url" | "link_label" | "starts_on" | "ends_on", string>>;

/** `target` is an announcement to edit, "new" to add one, or null when closed. */
function AnnouncementDialog({ target, onClose }: { target: Announcement | "new" | null; onClose: () => void }) {
  const [input, setInput] = React.useState<AnnouncementInput>(emptyInput);
  const [errors, setErrors] = React.useState<AnnouncementErrors>({});
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (target === null) return;
    setInput(
      target === "new"
        ? emptyInput
        : {
            title: target.title,
            body: target.body,
            link_url: target.link_url ?? "",
            link_label: target.link_label ?? "",
            starts_on: target.starts_on ?? "",
            ends_on: target.ends_on ?? "",
            is_published: target.is_published,
          },
    );
    setErrors({});
    setError(null);
  }, [target]);

  const save = useMutation({
    mutationFn: () =>
      target === "new" || target === null ? createAnnouncement(input) : updateAnnouncement(target.id, input),
    onSuccess: () => {
      toast.success(target === "new" ? "Announcement added." : "Announcement saved.");
      onClose();
    },
    onError: (e) => setError(getErrorMessage(e)),
  });

  function set<F extends keyof AnnouncementInput>(field: F, value: AnnouncementInput[F]) {
    setInput((previous) => ({ ...previous, [field]: value }));
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const hasLink = input.link_url.trim() !== "";
    const found = collectErrors({
      title: rules.required(input.title, "Enter a title.") ?? rules.maxLength(input.title, 160, "the title"),
      body: rules.maxLength(input.body, 600, "the message"),
      link_url: rules.link(input.link_url),
      link_label: hasLink
        ? (rules.required(input.link_label, "Enter the wording for the link.") ?? rules.maxLength(input.link_label, 60, "the link wording"))
        : null,
      starts_on: input.starts_on && !isISODate(input.starts_on) ? "Enter a valid date." : null,
      ends_on:
        input.ends_on && !isISODate(input.ends_on)
          ? "Enter a valid date."
          : input.starts_on && input.ends_on && input.ends_on < input.starts_on
            ? "The last day cannot be before the first day."
            : null,
    });
    setErrors(found ?? {});
    if (found) return;
    setError(null);
    save.mutate();
  }

  return (
    <Dialog open={target !== null} onOpenChange={(open) => (!open && !save.isPending ? onClose() : undefined)}>
      <DialogContent size="md">
        <form onSubmit={submit} noValidate>
          <DialogHeader
            title={target === "new" ? "Add an announcement" : "Edit announcement"}
            description="A short notice shown across the top of the website, such as a holiday schedule or a private-event closure."
          />
          <DialogBody className="space-y-4">
            <TextField label="Title" value={input.title} onChange={(v) => set("title", v)} error={errors.title} maxLength={160} />
            <TextAreaField
              label="Message"
              value={input.body}
              onChange={(v) => set("body", v)}
              error={errors.body}
              maxLength={600}
              rows={3}
              optional
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField
                label="Link"
                value={input.link_url}
                onChange={(v) => set("link_url", v)}
                error={errors.link_url}
                hint="A page of this site such as /reserve, or a full https:// address."
                placeholder="/reserve"
                optional
              />
              <TextField
                label="Link wording"
                value={input.link_label}
                onChange={(v) => set("link_label", v)}
                error={errors.link_label}
                hint="Needed only when a link is given."
                maxLength={60}
                optional={input.link_url.trim() === ""}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField
                label="First day shown"
                type="date"
                value={input.starts_on}
                onChange={(v) => set("starts_on", v)}
                error={errors.starts_on}
                hint="Leave empty to show it straight away."
                max={input.ends_on || undefined}
                optional
              />
              <TextField
                label="Last day shown"
                type="date"
                value={input.ends_on}
                onChange={(v) => set("ends_on", v)}
                error={errors.ends_on}
                hint="Leave empty for no end date."
                min={input.starts_on || undefined}
                optional
              />
            </div>
            <SwitchRow
              label="Published"
              description="When off, the announcement is kept here but never shown, whatever its dates."
              checked={input.is_published}
              onCheckedChange={(v) => set("is_published", v)}
            />
            <FormError message={error} />
          </DialogBody>
          <DialogFooter>
            <Button variant="ghost" onClick={onClose} disabled={save.isPending}>
              Cancel
            </Button>
            <Button type="submit" loading={save.isPending}>
              {target === "new" ? "Add announcement" : "Save announcement"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function AnnouncementsSection() {
  const query = useAnnouncements();
  const today = todayInManila();
  const [editing, setEditing] = React.useState<Announcement | "new" | null>(null);
  const [deleting, setDeleting] = React.useState<Announcement | null>(null);

  const announcements = query.data ?? [];

  const togglePublished = useMutation({
    mutationFn: (item: Announcement) => setAnnouncementPublished(item.id, !item.is_published),
    onSuccess: (_result, item) =>
      toast.success(item.is_published ? "Announcement unpublished." : "Announcement published."),
    onError: (e) => toast.error(getErrorMessage(e)),
  });

  return (
    <div>
      <SectionHeading
        title="Announcements"
        description="Notices shown across the top of the website between the dates you set. Dates follow Philippine time."
        viewHref="/"
        actions={
          <Button size="sm" onClick={() => setEditing("new")}>
            <Plus aria-hidden />
            Add an announcement
          </Button>
        }
      />

      {query.isPending ? (
        <LoadingBlock label="Loading announcements" />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : announcements.length === 0 ? (
        <Card>
          <EmptyState
            title="No announcements"
            description="Nothing is shown across the top of the website. Add one when you have a notice for guests."
            action={
              <Button onClick={() => setEditing("new")}>
                <Plus aria-hidden />
                Add an announcement
              </Button>
            }
          />
        </Card>
      ) : (
        <Card>
          <ul className="divide-y divide-line">
            {announcements.map((item) => (
              <li key={item.id} className="flex flex-wrap items-start gap-x-4 gap-y-3 p-4 sm:p-5">
                <div className="min-w-0 flex-1 basis-64">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                    <p className="text-sm font-medium text-charcoal">{item.title}</p>
                    <StateBadge announcement={item} today={today} />
                  </div>
                  {item.body ? <p className="mt-1 text-sm leading-relaxed text-muted">{item.body}</p> : null}
                  <p className="tnum mt-1.5 text-[13px] text-muted">{describeDates(item)}</p>
                  {item.link_url ? (
                    <p className="mt-0.5 break-all text-[13px] text-muted">
                      Link: {item.link_label ? `“${item.link_label}” → ` : ""}
                      {item.link_url}
                    </p>
                  ) : null}
                </div>
                <div className="flex items-center gap-3">
                  <label className="flex items-center gap-2 text-[13px] text-charcoal">
                    <Switch
                      checked={item.is_published}
                      onCheckedChange={() => togglePublished.mutate(item)}
                      disabled={togglePublished.isPending}
                      aria-label={`Published: ${item.title}`}
                    />
                    Published
                  </label>
                  <div className="flex items-center gap-0.5">
                    <Tooltip label="Edit">
                      <Button variant="ghost" size="icon-sm" onClick={() => setEditing(item)} aria-label={`Edit ${item.title}`}>
                        <Pencil aria-hidden />
                      </Button>
                    </Tooltip>
                    <Tooltip label="Delete">
                      <Button variant="ghost" size="icon-sm" onClick={() => setDeleting(item)} aria-label={`Delete ${item.title}`}>
                        <Trash2 aria-hidden />
                      </Button>
                    </Tooltip>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <AnnouncementDialog target={editing} onClose={() => setEditing(null)} />
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => (open ? undefined : setDeleting(null))}
        title="Delete this announcement?"
        description={deleting ? <>“{deleting.title}” is removed for good. To take it down but keep it, unpublish it instead.</> : null}
        confirmLabel="Delete announcement"
        tone="danger"
        onConfirm={async () => {
          if (!deleting) return;
          await deleteAnnouncement(deleting.id);
          toast.success("Announcement deleted.");
        }}
      />
    </div>
  );
}
