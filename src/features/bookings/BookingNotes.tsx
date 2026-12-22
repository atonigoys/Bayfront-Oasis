import { useMutation } from "@tanstack/react-query";
import { Pencil } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";
import { getErrorMessage } from "@/lib/errors";
import { invalidateFinancials } from "@/lib/query";
import { blankToNull } from "@/lib/utils";
import { type BookingDetail, updateBooking } from "./api";

interface EditableTextProps {
  bookingId: string;
  field: "special_requests" | "internal_notes";
  label: string;
  /** Who sees this text. */
  audience: string;
  value: string | null;
  emptyText: string;
}

/** One block of free text on a reservation that can be edited in place. */
function EditableText({ bookingId, field, label, audience, value, emptyText }: EditableTextProps) {
  const [editing, setEditing] = React.useState(false);
  const [draft, setDraft] = React.useState(value ?? "");
  const [error, setError] = React.useState<string | null>(null);
  const id = React.useId();

  const save = useMutation({
    mutationFn: (text: string) => updateBooking(bookingId, { [field]: blankToNull(text) }),
    onSuccess: async () => {
      await invalidateFinancials();
      toast.success(`${label} saved.`);
      setEditing(false);
    },
    onError: (e) => setError(getErrorMessage(e)),
  });

  function start() {
    setDraft(value ?? "");
    setError(null);
    setEditing(true);
  }

  return (
    <section aria-labelledby={`${id}-label`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 id={`${id}-label`} className="text-sm font-semibold text-charcoal">
            {label}
          </h3>
          <p className="text-xs text-muted">{audience}</p>
        </div>
        {!editing ? (
          <Button variant="ghost" size="sm" onClick={start} aria-label={`Edit ${label.toLowerCase()}`}>
            <Pencil aria-hidden />
            Edit
          </Button>
        ) : null}
      </div>
      {editing ? (
        <form
          className="mt-2 space-y-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (draft.length > 2000) return setError("Keep this under 2,000 characters.");
            setError(null);
            save.mutate(draft);
          }}
        >
          <Textarea
            rows={4}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            maxLength={2000}
            aria-labelledby={`${id}-label`}
            autoFocus
          />
          <FormError message={error} />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={() => setEditing(false)} disabled={save.isPending}>
              Cancel
            </Button>
            <Button type="submit" size="sm" loading={save.isPending}>
              Save
            </Button>
          </div>
        </form>
      ) : value ? (
        <p className="mt-2 whitespace-pre-line break-words text-sm leading-relaxed text-charcoal">{value}</p>
      ) : (
        <p className="mt-2 text-sm text-faint">{emptyText}</p>
      )}
    </section>
  );
}

/** The guest's requests and the staff's own notes, each editable in place. */
export function BookingNotes({ booking }: { booking: Pick<BookingDetail, "id" | "special_requests" | "internal_notes"> }) {
  return (
    <div className="grid gap-6 sm:grid-cols-2">
      <EditableText
        bookingId={booking.id}
        field="special_requests"
        label="Special requests"
        audience="From the guest. Shown to them when they look up the reservation."
        value={booking.special_requests}
        emptyText="No special requests."
      />
      <EditableText
        bookingId={booking.id}
        field="internal_notes"
        label="Internal notes"
        audience="Seen by staff only."
        value={booking.internal_notes}
        emptyText="No internal notes."
      />
    </div>
  );
}
