import { useMutation } from "@tanstack/react-query";
import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, LoadingBlock } from "@/components/ui/display";
import { FormError } from "@/components/ui/field";
import { Label, Textarea } from "@/components/ui/input";
import { formatDateTime } from "@/lib/dates";
import { getErrorMessage } from "@/lib/errors";
import { invalidateFinancials } from "@/lib/query";
import type { BookingEventType } from "@/types/domain";
import { addBookingNote, type BookingTimelineEntry, useBookingTimeline } from "./api";

const typeLabels: Record<BookingEventType, string> = {
  created: "Created",
  status: "Status",
  updated: "Change",
  payment: "Payment",
  refund: "Refund",
  payment_voided: "Voided entry",
  note: "Note",
  converted: "Converted to sale",
};

function actorName(entry: BookingTimelineEntry): string {
  if (entry.actor?.full_name) return entry.actor.full_name;
  if (entry.type === "created" && entry.meta?.source === "website") return "Guest, on the website";
  return "System";
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

/** The reservation's full history of updates and payments, newest first, with a box for adding a note. */
export function BookingTimeline({ bookingId }: { bookingId: string }) {
  const query = useBookingTimeline(bookingId);
  const [note, setNote] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const noteId = React.useId();

  const add = useMutation({
    mutationFn: (value: string) => addBookingNote(bookingId, value),
    onSuccess: async () => {
      setNote("");
      setError(null);
      await invalidateFinancials();
      toast.success("Note added to the timeline.");
    },
    onError: (e) => setError(getErrorMessage(e)),
  });

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const value = note.trim();
    if (!value) return setError("Write the note first.");
    if (value.length > 2000) return setError("Keep the note under 2,000 characters.");
    setError(null);
    add.mutate(value);
  }

  return (
    <div>
      <form onSubmit={submit} className="space-y-2 border-b border-line px-5 pb-5" noValidate>
        <Label htmlFor={noteId}>Add a note</Label>
        <Textarea
          id={noteId}
          rows={2}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={2000}
          placeholder="e.g. Guest called to ask about parking"
          aria-invalid={error ? true : undefined}
        />
        <FormError message={error} />
        <div className="flex justify-end">
          <Button type="submit" size="sm" variant="outline" loading={add.isPending} disabled={note.trim() === ""}>
            Add note
          </Button>
        </div>
      </form>

      {query.isPending ? (
        <LoadingBlock label="Loading the timeline" className="min-h-32" />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} title="The timeline could not be loaded" />
      ) : query.data.length === 0 ? (
        <EmptyState title="Nothing recorded yet" className="py-8" />
      ) : (
        <ol className="divide-y divide-line">
          {query.data.map((entry) => {
            const reason = entry.type === "status" ? text(entry.meta?.reason) : null;
            const paymentRef = entry.type === "payment" || entry.type === "refund" ? text(entry.meta?.reference) : null;
            const referenceNo = text(entry.meta?.reference_no);
            return (
              <li key={entry.id} className="px-5 py-3.5">
                <p className="whitespace-pre-line break-words text-sm leading-relaxed text-charcoal">{entry.description}</p>
                {reason ? <p className="mt-0.5 text-[13px] leading-snug text-muted">Reason: {reason}</p> : null}
                {paymentRef ? (
                  <p className="tnum mt-0.5 text-[13px] text-muted">
                    {paymentRef}
                    {referenceNo ? ` · Ref. ${referenceNo}` : ""}
                  </p>
                ) : null}
                <p className="mt-1 text-xs text-muted">
                  <span className="font-medium text-walnut-soft">{typeLabels[entry.type] ?? "Entry"}</span> ·{" "}
                  {actorName(entry)} · <time dateTime={entry.created_at} className="tnum">{formatDateTime(entry.created_at)}</time>
                </p>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
