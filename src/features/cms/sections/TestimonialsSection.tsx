import { useMutation } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Pencil, Plus, Trash2 } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader } from "@/components/ui/dialog";
import { Card, EmptyState, ErrorState, LoadingBlock, SampleBadge } from "@/components/ui/display";
import { FormError } from "@/components/ui/field";
import { Switch, SwitchRow, Tooltip } from "@/components/ui/menus";
import { useTestimonials } from "@/features/content/api";
import { getErrorMessage } from "@/lib/errors";
import { cn } from "@/lib/utils";
import type { Testimonial } from "@/types/domain";
import {
  createTestimonial,
  deleteTestimonial,
  moveBeside,
  reorderTestimonials,
  type TestimonialInput,
  updateTestimonial,
} from "../api";
import { collectErrors, rules, SectionHeading, TextAreaField, TextField } from "../forms";

const emptyInput: TestimonialInput = { author_name: "", author_detail: "", quote: "", is_published: true };

/** `target` is a testimonial to edit, "new" to add one, or null when closed. */
function TestimonialDialog({
  target,
  existing,
  onClose,
}: {
  target: Testimonial | "new" | null;
  existing: Testimonial[];
  onClose: () => void;
}) {
  const [input, setInput] = React.useState<TestimonialInput>(emptyInput);
  const [errors, setErrors] = React.useState<Partial<Record<"author_name" | "author_detail" | "quote", string>>>({});
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (target === null) return;
    setInput(
      target === "new"
        ? emptyInput
        : {
            author_name: target.author_name,
            author_detail: target.author_detail,
            quote: target.quote,
            is_published: target.is_published,
          },
    );
    setErrors({});
    setError(null);
  }, [target]);

  const save = useMutation({
    mutationFn: () =>
      target === "new" || target === null ? createTestimonial(input, existing) : updateTestimonial(target.id, input),
    onSuccess: () => {
      toast.success(target === "new" ? "Testimonial added." : "Testimonial saved.");
      onClose();
    },
    onError: (e) => setError(getErrorMessage(e)),
  });

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const found = collectErrors({
      author_name:
        rules.required(input.author_name, "Enter the guest's name.") ?? rules.maxLength(input.author_name, 120, "the name"),
      author_detail: rules.maxLength(input.author_detail, 120, "this line"),
      quote: rules.required(input.quote, "Enter what the guest said.") ?? rules.maxLength(input.quote, 1200, "the testimonial"),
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
            title={target === "new" ? "Add a testimonial" : "Edit testimonial"}
            description="Publish only what a real guest said, in their words and with their permission."
          />
          <DialogBody className="space-y-4">
            <TextAreaField
              label="What the guest said"
              value={input.quote}
              onChange={(quote) => setInput((v) => ({ ...v, quote }))}
              error={errors.quote}
              maxLength={1200}
              rows={5}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField
                label="Guest's name"
                value={input.author_name}
                onChange={(author_name) => setInput((v) => ({ ...v, author_name }))}
                error={errors.author_name}
                hint="As they agreed to be named."
                maxLength={120}
              />
              <TextField
                label="Occasion"
                value={input.author_detail}
                onChange={(author_detail) => setInput((v) => ({ ...v, author_detail }))}
                error={errors.author_detail}
                hint="For example the event they held here."
                maxLength={120}
                optional
              />
            </div>
            <SwitchRow
              label="Show on the website"
              checked={input.is_published}
              onCheckedChange={(is_published) => setInput((v) => ({ ...v, is_published }))}
            />
            <FormError message={error} />
          </DialogBody>
          <DialogFooter>
            <Button variant="ghost" onClick={onClose} disabled={save.isPending}>
              Cancel
            </Button>
            <Button type="submit" loading={save.isPending}>
              {target === "new" ? "Add testimonial" : "Save testimonial"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function TestimonialsSection() {
  const query = useTestimonials();
  const [editing, setEditing] = React.useState<Testimonial | "new" | null>(null);
  const [deleting, setDeleting] = React.useState<Testimonial | null>(null);

  const testimonials = React.useMemo(() => query.data ?? [], [query.data]);

  const togglePublished = useMutation({
    mutationFn: (item: Testimonial) => updateTestimonial(item.id, { is_published: !item.is_published }),
    onSuccess: (_result, item) =>
      toast.success(item.is_published ? "Testimonial hidden from the website." : "Testimonial published."),
    onError: (e) => toast.error(getErrorMessage(e)),
  });

  const reorder = useMutation({
    mutationFn: ({ item, neighbour, where }: { item: Testimonial; neighbour: Testimonial; where: "before" | "after" }) =>
      reorderTestimonials(
        moveBeside(
          testimonials.map((t) => t.id),
          item.id,
          neighbour.id,
          where,
        ),
        testimonials,
      ),
    onError: (e) => toast.error(getErrorMessage(e, "The order could not be saved.")),
  });

  return (
    <div>
      <SectionHeading
        title="Testimonials"
        description="Words from guests, shown on the homepage. Publish only genuine feedback from real guests who have agreed to be quoted; never write one yourself."
        viewHref="/"
        actions={
          <Button size="sm" onClick={() => setEditing("new")}>
            <Plus aria-hidden />
            Add a testimonial
          </Button>
        }
      />

      {query.isPending ? (
        <LoadingBlock label="Loading testimonials" />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : testimonials.length === 0 ? (
        <Card>
          <EmptyState
            title="No testimonials yet"
            description="The testimonials block stays off the website until you add and publish one."
            action={
              <Button onClick={() => setEditing("new")}>
                <Plus aria-hidden />
                Add a testimonial
              </Button>
            }
          />
        </Card>
      ) : (
        <Card>
          <ul className={cn("divide-y divide-line transition-opacity", reorder.isPending && "opacity-60")}>
            {testimonials.map((item, index) => {
              const previous = testimonials[index - 1];
              const next = testimonials[index + 1];
              return (
                <li key={item.id} className="flex flex-wrap items-start gap-x-4 gap-y-3 p-4 sm:p-5">
                  <div className="min-w-0 flex-1 basis-64">
                    <p className={cn("text-sm leading-relaxed", item.is_published ? "text-charcoal" : "text-muted")}>
                      “{item.quote}”
                    </p>
                    <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted">
                      <span className="font-medium text-charcoal">{item.author_name}</span>
                      {item.author_detail ? <span>{item.author_detail}</span> : null}
                      {item.is_sample ? <SampleBadge /> : null}
                    </p>
                    {item.is_sample ? (
                      <p className="mt-1 text-xs text-muted">Sample entries are never shown to website visitors.</p>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-3">
                    <label className="flex items-center gap-2 text-[13px] text-charcoal">
                      <Switch
                        checked={item.is_published}
                        onCheckedChange={() => togglePublished.mutate(item)}
                        disabled={togglePublished.isPending}
                        aria-label={`Published: testimonial from ${item.author_name}`}
                      />
                      Published
                    </label>
                    <div className="flex items-center gap-0.5">
                      <Tooltip label="Move up">
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          disabled={!previous || reorder.isPending}
                          onClick={() => previous && reorder.mutate({ item, neighbour: previous, where: "before" })}
                          aria-label={`Move the testimonial from ${item.author_name} up`}
                        >
                          <ArrowUp aria-hidden />
                        </Button>
                      </Tooltip>
                      <Tooltip label="Move down">
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          disabled={!next || reorder.isPending}
                          onClick={() => next && reorder.mutate({ item, neighbour: next, where: "after" })}
                          aria-label={`Move the testimonial from ${item.author_name} down`}
                        >
                          <ArrowDown aria-hidden />
                        </Button>
                      </Tooltip>
                      <Tooltip label="Edit">
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => setEditing(item)}
                          aria-label={`Edit the testimonial from ${item.author_name}`}
                        >
                          <Pencil aria-hidden />
                        </Button>
                      </Tooltip>
                      <Tooltip label="Delete">
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => setDeleting(item)}
                          aria-label={`Delete the testimonial from ${item.author_name}`}
                        >
                          <Trash2 aria-hidden />
                        </Button>
                      </Tooltip>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      <TestimonialDialog target={editing} existing={testimonials} onClose={() => setEditing(null)} />
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => (open ? undefined : setDeleting(null))}
        title="Delete this testimonial?"
        description={
          deleting ? <>The testimonial from {deleting.author_name} is removed for good.</> : null
        }
        confirmLabel="Delete testimonial"
        tone="danger"
        onConfirm={async () => {
          if (!deleting) return;
          await deleteTestimonial(deleting.id);
          toast.success("Testimonial deleted.");
        }}
      />
    </div>
  );
}
