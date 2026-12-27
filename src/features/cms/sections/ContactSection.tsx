import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/display";
import { Input, Label } from "@/components/ui/input";
import { Tooltip } from "@/components/ui/menus";
import { useBusinessSettings } from "@/features/content/api";
import { getErrorMessage } from "@/lib/errors";
import { blankToNull } from "@/lib/utils";
import type { OpeningHours } from "@/types/domain";
import { cleanOpeningHours, saveBusinessSettings } from "../api";
import {
  collectErrors,
  rules,
  SaveBar,
  SectionHeading,
  TextAreaField,
  TextField,
  useDraft,
  useUnsavedFlag,
} from "../forms";

interface ContactDraft {
  address: string;
  phone: string;
  email: string;
  facebook_url: string;
  instagram_url: string;
  map_url: string;
  opening_hours: OpeningHours[];
}

type ContactErrors = Partial<Record<keyof ContactDraft, string>>;

function OpeningHoursEditor({
  value,
  onChange,
  error,
}: {
  value: OpeningHours[];
  onChange: (next: OpeningHours[]) => void;
  error?: string;
}) {
  const baseId = React.useId();

  function update(index: number, changes: Partial<OpeningHours>) {
    onChange(value.map((row, i) => (i === index ? { ...row, ...changes } : row)));
  }
  function move(index: number, by: -1 | 1) {
    const target = index + by;
    if (target < 0 || target >= value.length) return;
    const next = [...value];
    [next[index], next[target]] = [next[target], next[index]];
    onChange(next);
  }

  return (
    <div className="space-y-3">
      {value.length === 0 ? (
        <p className="text-[13px] text-muted">
          No opening hours entered. The website leaves the hours out until you add them.
        </p>
      ) : (
        <ul className="space-y-3">
          {value.map((row, index) => (
            <li key={index} className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-x-2 gap-y-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
              <div className="col-span-2 space-y-1.5 sm:col-span-1">
                <Label htmlFor={`${baseId}-label-${index}`}>Days</Label>
                <Input
                  id={`${baseId}-label-${index}`}
                  value={row.label}
                  onChange={(e) => update(index, { label: e.target.value })}
                  placeholder="e.g. Monday to Friday"
                  maxLength={60}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={`${baseId}-hours-${index}`}>Hours</Label>
                <Input
                  id={`${baseId}-hours-${index}`}
                  value={row.hours}
                  onChange={(e) => update(index, { hours: e.target.value })}
                  placeholder="e.g. 11:00 AM – 10:00 PM"
                  maxLength={60}
                />
              </div>
              <div className="flex gap-0.5 pb-1">
                <Tooltip label="Move up">
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => move(index, -1)}
                    disabled={index === 0}
                    aria-label={`Move row ${index + 1} up`}
                  >
                    <ArrowUp aria-hidden />
                  </Button>
                </Tooltip>
                <Tooltip label="Move down">
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => move(index, 1)}
                    disabled={index === value.length - 1}
                    aria-label={`Move row ${index + 1} down`}
                  >
                    <ArrowDown aria-hidden />
                  </Button>
                </Tooltip>
                <Tooltip label="Remove">
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => onChange(value.filter((_, i) => i !== index))}
                    aria-label={`Remove row ${index + 1}`}
                  >
                    <Trash2 aria-hidden />
                  </Button>
                </Tooltip>
              </div>
            </li>
          ))}
        </ul>
      )}
      {error ? (
        <p role="alert" className="text-[13px] text-danger">
          {error}
        </p>
      ) : null}
      <Button variant="outline" size="sm" onClick={() => onChange([...value, { label: "", hours: "" }])} disabled={value.length >= 14}>
        <Plus aria-hidden />
        Add a row
      </Button>
    </div>
  );
}

export function ContactSection() {
  const { settings } = useBusinessSettings();

  const saved = React.useMemo<ContactDraft>(
    () => ({
      address: settings.address ?? "",
      phone: settings.phone ?? "",
      email: settings.email ?? "",
      facebook_url: settings.facebook_url ?? "",
      instagram_url: settings.instagram_url ?? "",
      map_url: settings.map_url ?? "",
      opening_hours: settings.opening_hours,
    }),
    [settings],
  );

  const form = useDraft(saved);
  useUnsavedFlag(form.dirty);
  const { draft } = form;
  const [errors, setErrors] = React.useState<ContactErrors>({});
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const hours = cleanOpeningHours(draft.opening_hours);
    const found = collectErrors({
      address: rules.maxLength(draft.address, 300, "the address"),
      phone: rules.phone(draft.phone) ?? rules.maxLength(draft.phone, 60, "the number"),
      email: rules.email(draft.email),
      facebook_url: rules.url(draft.facebook_url),
      instagram_url: rules.url(draft.instagram_url),
      map_url: rules.url(draft.map_url),
      opening_hours: hours.some((row) => row.label === "" || row.hours === "")
        ? "Fill in both the days and the hours on every row, or remove the row."
        : null,
    });
    setErrors(found ?? {});
    if (found) return;

    // What is stored: trimmed, with the email in lower case.
    const tidy: ContactDraft = {
      address: draft.address.trim(),
      phone: draft.phone.trim(),
      email: draft.email.trim().toLowerCase(),
      facebook_url: draft.facebook_url.trim(),
      instagram_url: draft.instagram_url.trim(),
      map_url: draft.map_url.trim(),
      opening_hours: hours,
    };

    setSaving(true);
    setError(null);
    try {
      await saveBusinessSettings({
        address: blankToNull(tidy.address),
        phone: blankToNull(tidy.phone),
        email: blankToNull(tidy.email),
        facebook_url: blankToNull(tidy.facebook_url),
        instagram_url: blankToNull(tidy.instagram_url),
        map_url: blankToNull(tidy.map_url),
        opening_hours: tidy.opening_hours,
      });
      form.setDraft(tidy);
      toast.success("Contact information saved. It is live on the website.");
    } catch (e) {
      setError(getErrorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <SectionHeading
        title="Contact information"
        description="How guests find and reach you. These details appear on the Contact page, in the website footer and on printed receipts. Anything left empty is simply not shown."
        viewHref="/contact"
      />
      <form onSubmit={submit} noValidate className="space-y-6">
        <Card>
          <CardHeader title="Address and contact" />
          <CardBody className="space-y-4">
            <TextAreaField
              label="Address"
              value={draft.address}
              onChange={(address) => form.patch({ address })}
              error={errors.address}
              maxLength={300}
              rows={2}
              optional
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField
                label="Contact number"
                type="tel"
                inputMode="tel"
                value={draft.phone}
                onChange={(phone) => form.patch({ phone })}
                error={errors.phone}
                autoComplete="off"
                optional
              />
              <TextField
                label="Email"
                type="email"
                value={draft.email}
                onChange={(email) => form.patch({ email })}
                error={errors.email}
                autoComplete="off"
                optional
              />
            </div>
            <TextField
              label="Map link"
              type="url"
              value={draft.map_url}
              onChange={(map_url) => form.patch({ map_url })}
              error={errors.map_url}
              hint="Open your place on Google Maps on a computer and copy the full address from the top of the browser. The Contact page shows the map from it. Short share links only show a link."
              placeholder="https://"
              optional
            />
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Social pages" description="Full links to your pages. Leave empty if you do not have one." />
          <CardBody className="grid gap-4 sm:grid-cols-2">
            <TextField
              label="Facebook page"
              type="url"
              value={draft.facebook_url}
              onChange={(facebook_url) => form.patch({ facebook_url })}
              error={errors.facebook_url}
              placeholder="https://"
              optional
            />
            <TextField
              label="Instagram profile"
              type="url"
              value={draft.instagram_url}
              onChange={(instagram_url) => form.patch({ instagram_url })}
              error={errors.instagram_url}
              placeholder="https://"
              optional
            />
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Opening hours"
            description="One row for each set of days that share the same hours, written the way you want guests to read them."
          />
          <CardBody>
            <OpeningHoursEditor
              value={draft.opening_hours}
              onChange={(opening_hours) => form.patch({ opening_hours })}
              error={errors.opening_hours}
            />
          </CardBody>
        </Card>

        <SaveBar
          dirty={form.dirty}
          saving={saving}
          error={error ?? (Object.keys(errors).length > 0 ? "Check the highlighted fields above." : null)}
          onDiscard={() => {
            form.reset();
            setErrors({});
            setError(null);
          }}
        />
      </form>
    </div>
  );
}
