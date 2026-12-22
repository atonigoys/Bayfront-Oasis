import * as React from "react";
import { Link, useLocation } from "react-router";
import { toast } from "sonner";
import { ImageUpload } from "@/components/admin/ImageUpload";
import { PageHeader } from "@/components/admin/PageHeader";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Badge, Card, CardBody, CardHeader, ErrorState, LoadingBlock, Spinner } from "@/components/ui/display";
import { FormError } from "@/components/ui/field";
import { SwitchRow } from "@/components/ui/menus";
import { type SampleDataCounts, saveBusinessSettings, setSampleData } from "@/features/cms/api";
import {
  collectErrors,
  FieldCaption,
  rules,
  SaveBar,
  TextAreaField,
  TextField,
  UnsavedChangesGuard,
  useDraft,
  useUnsavedFlag,
} from "@/features/cms/forms";
import { useBusinessSettings } from "@/features/content/api";
import { getErrorMessage } from "@/lib/errors";
import { blankToNull, plural } from "@/lib/utils";
import type { BusinessSettings } from "@/types/domain";

// ---------------------------------------------------------------------------
// Business details
// ---------------------------------------------------------------------------

interface DetailsDraft {
  business_name: string;
  legal_name: string;
  tin: string;
  receipt_footer: string;
}

function BusinessDetailsForm({ settings }: { settings: BusinessSettings }) {
  const saved = React.useMemo<DetailsDraft>(
    () => ({
      business_name: settings.business_name,
      legal_name: settings.legal_name,
      tin: settings.tin ?? "",
      receipt_footer: settings.receipt_footer ?? "",
    }),
    [settings],
  );

  const form = useDraft(saved);
  useUnsavedFlag(form.dirty);
  const { draft } = form;
  const [errors, setErrors] = React.useState<Partial<Record<keyof DetailsDraft, string>>>({});
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [logoError, setLogoError] = React.useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const found = collectErrors({
      business_name:
        rules.required(draft.business_name, "Enter the name the business trades under.") ??
        rules.maxLength(draft.business_name, 120, "the name"),
      legal_name:
        rules.required(draft.legal_name, "Enter the registered name of the business.") ??
        rules.maxLength(draft.legal_name, 200, "the registered name"),
      tin: rules.maxLength(draft.tin, 40, "the TIN"),
      receipt_footer: rules.maxLength(draft.receipt_footer, 300, "the receipt footer"),
    });
    setErrors(found ?? {});
    if (found) return;

    const tidy: DetailsDraft = {
      business_name: draft.business_name.trim(),
      legal_name: draft.legal_name.trim(),
      tin: draft.tin.trim(),
      receipt_footer: draft.receipt_footer.trim(),
    };

    setSaving(true);
    setError(null);
    try {
      await saveBusinessSettings({
        business_name: tidy.business_name,
        legal_name: tidy.legal_name,
        tin: blankToNull(tidy.tin),
        receipt_footer: blankToNull(tidy.receipt_footer),
      });
      form.setDraft(tidy);
      toast.success("Business details saved.");
    } catch (e) {
      setError(getErrorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  // The uploader replaces the stored file at once, so the logo is saved at once too.
  async function saveLogo(url: string | null): Promise<boolean> {
    setLogoError(null);
    try {
      await saveBusinessSettings({ logo_url: url });
      toast.success(url ? "Logo saved." : "Logo removed.");
      return true;
    } catch (e) {
      setLogoError(`The logo could not be saved. ${getErrorMessage(e)}`);
      return false;
    }
  }

  return (
    <Card>
      <CardHeader
        title="Business details"
        description="The names and registration details printed on receipts and shown in the website footer."
      />
      <CardBody>
        <form onSubmit={submit} noValidate className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              label="Business name"
              value={draft.business_name}
              onChange={(business_name) => form.patch({ business_name })}
              error={errors.business_name}
              hint="The name guests know you by."
              maxLength={120}
              autoComplete="off"
            />
            <TextField
              label="Registered name"
              value={draft.legal_name}
              onChange={(legal_name) => form.patch({ legal_name })}
              error={errors.legal_name}
              hint="The full name the business is registered under."
              maxLength={200}
              autoComplete="off"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              label="TIN"
              value={draft.tin}
              onChange={(tin) => form.patch({ tin })}
              error={errors.tin}
              hint="Tax identification number, printed on receipts when entered."
              maxLength={40}
              autoComplete="off"
              optional
            />
          </div>

          <TextAreaField
            label="Receipt footer"
            value={draft.receipt_footer}
            onChange={(receipt_footer) => form.patch({ receipt_footer })}
            error={errors.receipt_footer}
            hint="A short closing note printed at the bottom of every receipt."
            maxLength={300}
            rows={2}
            optional
          />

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

        <div className="mt-6 space-y-2 border-t border-line pt-5">
          <FieldCaption>Logo</FieldCaption>
          <div className="max-w-44">
            <ImageUpload
              value={settings.logo_url}
              onChange={saveLogo}
              folder="brand"
              aspect="square"
              maxDimension={800}
            />
          </div>
          <p className="max-w-xl text-[13px] leading-snug text-muted">
            The Bayfront-Oasis badge logo is built into the site. Upload a file here only to replace it everywhere:
            website, dashboard and receipts. It is saved as soon as the upload finishes. Remove it to go back to the
            built-in logo.
          </p>
          <FormError message={logoError} />
        </div>
      </CardBody>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Online reservations
// ---------------------------------------------------------------------------

interface ReservationsDraft {
  reservations_enabled: boolean;
  reservation_notice: string;
}

function ReservationsForm({ settings }: { settings: BusinessSettings }) {
  const saved = React.useMemo<ReservationsDraft>(
    () => ({
      reservations_enabled: settings.reservations_enabled,
      reservation_notice: settings.reservation_notice ?? "",
    }),
    [settings],
  );

  const form = useDraft(saved);
  useUnsavedFlag(form.dirty);
  const { draft } = form;
  const [noticeError, setNoticeError] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const problem = rules.maxLength(draft.reservation_notice, 400, "the notice");
    setNoticeError(problem);
    if (problem) return;

    const tidy: ReservationsDraft = {
      reservations_enabled: draft.reservations_enabled,
      reservation_notice: draft.reservation_notice.trim(),
    };

    setSaving(true);
    setError(null);
    try {
      await saveBusinessSettings({
        reservations_enabled: tidy.reservations_enabled,
        reservation_notice: blankToNull(tidy.reservation_notice),
      });
      form.setDraft(tidy);
      toast.success(
        tidy.reservations_enabled
          ? "Saved. The website is accepting reservation requests."
          : "Saved. The website is not accepting reservation requests.",
      );
    } catch (e) {
      setError(getErrorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader
        title="Online reservations"
        description="Whether visitors can send a reservation request from the website. Staff can always enter reservations from the dashboard."
        action={
          settings.reservations_enabled ? (
            <Badge tone="success" dot>
              Accepting requests
            </Badge>
          ) : (
            <Badge tone="warning" dot>
              Not accepting requests
            </Badge>
          )
        }
      />
      <CardBody>
        <form onSubmit={submit} noValidate className="space-y-5">
          <SwitchRow
            label="Accept reservation requests on the website"
            description="When this is off, the reservation form is replaced by the notice below."
            checked={draft.reservations_enabled}
            onCheckedChange={(reservations_enabled) => form.patch({ reservations_enabled })}
          />
          <TextAreaField
            label="Notice shown when requests are off"
            value={draft.reservation_notice}
            onChange={(reservation_notice) => form.patch({ reservation_notice })}
            error={noticeError}
            hint={
              draft.reservations_enabled
                ? "Kept for the next time requests are switched off."
                : "Leave empty to show the website's standard wording."
            }
            maxLength={400}
            rows={3}
            optional
          />
          <SaveBar
            dirty={form.dirty}
            saving={saving}
            error={error}
            onDiscard={() => {
              form.reset();
              setNoticeError(null);
              setError(null);
            }}
          />
        </form>
      </CardBody>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Sample data
// ---------------------------------------------------------------------------

function describeCounts(counts: SampleDataCounts): string {
  return [
    plural(counts.sales, "sale"),
    plural(counts.bookings, "reservation"),
    plural(counts.expenses, "expense"),
  ].join(", ");
}

function SampleDataSection({ settings }: { settings: BusinessSettings }) {
  const loaded = settings.sample_data_loaded;
  const [confirm, setConfirm] = React.useState<"load" | "remove" | null>(null);
  const [working, setWorking] = React.useState<"load" | "remove" | null>(null);

  async function run(action: "load" | "remove") {
    setWorking(action);
    try {
      const result = await setSampleData(action);
      toast.success(
        action === "load"
          ? `Sample data loaded: ${describeCounts(result)}.`
          : `Sample data removed: ${describeCounts(result)}.`,
      );
    } finally {
      setWorking(null);
    }
  }

  return (
    <section id="sample-data" aria-labelledby="sample-data-title" className="scroll-mt-24" tabIndex={-1}>
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 px-5 pt-5">
          <div className="min-w-0">
            <h2 id="sample-data-title" className="text-[15px] font-semibold leading-snug text-charcoal">
              Sample data
            </h2>
            <p className="mt-0.5 text-[13px] leading-snug text-muted">
              Made-up records for trying the dashboard out before real ones exist.
            </p>
          </div>
          {loaded ? (
            <Badge tone="warning" dot>
              Loaded
            </Badge>
          ) : (
            <Badge tone="neutral">Not loaded</Badge>
          )}
        </div>
        <CardBody className="space-y-4">
          <div className="max-w-2xl space-y-3 text-sm leading-relaxed text-charcoal">
            <p>
              Loading the sample data adds invented menu items, event packages, customers, sales, payments,
              reservations, expenses, gallery photos and testimonials, so the lists, charts and reports have something
              to show. None of it describes the real business.
            </p>
            <ul className="list-disc space-y-1.5 pl-5 text-muted">
              <li>Every sample record carries a “Sample” label in the dashboard.</li>
              <li>Sample records are never shown to visitors on the website.</li>
              <li>
                While it is loaded, the dashboard figures and reports include the sample sales, payments and expenses
                alongside your own records.
              </li>
              <li>
                Removing it deletes every sample record in one step. Sample customers and menu categories that your own
                records have since used are kept, and stop being labelled as samples.
              </li>
            </ul>
          </div>

          {loaded ? (
            <p className="max-w-2xl rounded-sm border border-warning/25 bg-warning-wash px-3 py-2 text-[13px] leading-snug text-warning">
              Sample data is loaded. Remove it before you rely on the figures in the dashboard and reports.
            </p>
          ) : null}

          <div className="flex flex-wrap items-center gap-3">
            {loaded ? (
              <Button variant="danger-outline" onClick={() => setConfirm("remove")} disabled={working !== null}>
                Remove sample data
              </Button>
            ) : (
              <Button variant="outline" onClick={() => setConfirm("load")} disabled={working !== null}>
                Load sample data
              </Button>
            )}
            {working ? (
              <p className="flex items-center gap-2 text-[13px] text-muted">
                <Spinner className="size-4" label={working === "load" ? "Loading sample data" : "Removing sample data"} />
                <span aria-hidden>
                  {working === "load" ? "Loading sample data. This can take a moment…" : "Removing sample data…"}
                </span>
              </p>
            ) : null}
          </div>
        </CardBody>
      </Card>

      <ConfirmDialog
        open={confirm === "load"}
        onOpenChange={(open) => setConfirm(open ? "load" : null)}
        title="Load the sample data?"
        description="Invented menu items, packages, customers, sales, reservations and expenses will be added and labelled “Sample”. They appear in the dashboard and reports until you remove them, and are never shown on the website."
        confirmLabel="Load sample data"
        onConfirm={() => run("load")}
      />
      <ConfirmDialog
        open={confirm === "remove"}
        onOpenChange={(open) => setConfirm(open ? "remove" : null)}
        title="Remove the sample data?"
        description="Every sample record is deleted, including sample sales, payments, reservations and expenses. Your own records are not touched. This cannot be undone, though the sample data can be loaded again."
        confirmLabel="Remove sample data"
        tone="danger"
        onConfirm={() => run("remove")}
      />
    </section>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

/** Scrolls to the element named in the URL hash once the page content exists. */
function useScrollToHash(ready: boolean) {
  const { hash } = useLocation();
  React.useEffect(() => {
    if (!ready || !hash) return;
    const target = document.getElementById(decodeURIComponent(hash.slice(1)));
    if (!target) return;
    target.scrollIntoView({ block: "start" });
    target.focus({ preventScroll: true });
  }, [ready, hash]);
}

export default function SettingsPage() {
  const query = useBusinessSettings();
  const ready = query.isSuccess;
  useScrollToHash(ready);

  return (
    <UnsavedChangesGuard>
      <PageHeader
        title="Settings"
        description="Details about the business, online reservations and the sample dataset. Only administrators can open this page."
      />

      {query.isPending ? (
        <LoadingBlock label="Loading settings" className="min-h-72" />
      ) : query.isError ? (
        // The forms are not shown on built-in defaults: saving those would overwrite the real settings.
        <Card>
          <ErrorState title="The settings could not be loaded" error={query.error} onRetry={() => void query.refetch()} />
        </Card>
      ) : (
        <div className="max-w-3xl space-y-6">
          <BusinessDetailsForm settings={query.settings} />
          <ReservationsForm settings={query.settings} />

          <Card>
            <CardHeader
              title="Contact details and opening hours"
              description="The address, contact number, email, social pages and opening hours are edited with the rest of the website content."
              action={
                <Button asChild variant="outline" size="sm">
                  <Link to="/admin/website/contact">Edit contact information</Link>
                </Button>
              }
            />
            <div className="pb-5" />
          </Card>

          <SampleDataSection settings={query.settings} />
        </div>
      )}
    </UnsavedChangesGuard>
  );
}
