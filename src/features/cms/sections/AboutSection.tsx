import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import * as React from "react";
import { ImageUpload } from "@/components/admin/ImageUpload";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/display";
import { FormSection } from "@/components/ui/field";
import { Tooltip } from "@/components/ui/menus";
import type { Highlight } from "@/features/content/defaults";
import { stockImages } from "@/lib/constants";
import { collectErrors, FieldCaption, rules, SaveBar, SectionHeading, TextAreaField, TextField } from "../forms";
import { useContentForm } from "../useContentForm";

const MAX_HIGHLIGHTS = 6;

type AboutErrors = Partial<
  Record<
    | "heading"
    | "introduction"
    | "story_heading"
    | "story"
    | "philosophy_heading"
    | "philosophy"
    | "dining_heading"
    | "dining"
    | "highlights",
    string
  >
>;

function HighlightsEditor({
  value,
  onChange,
  error,
}: {
  value: Highlight[];
  onChange: (next: Highlight[]) => void;
  error?: string;
}) {
  function update(index: number, changes: Partial<Highlight>) {
    onChange(value.map((item, i) => (i === index ? { ...item, ...changes } : item)));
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
        <p className="text-[13px] text-muted">No highlights. The highlights block is left off the About page.</p>
      ) : (
        <ol className="space-y-3">
          {value.map((item, index) => (
            <li key={index} className="rounded-sm border border-line p-3 sm:p-4">
              <div className="flex flex-wrap items-start gap-3">
                <div className="min-w-0 flex-1 space-y-3">
                  <TextField
                    label={`Highlight ${index + 1} title`}
                    value={item.title}
                    onChange={(title) => update(index, { title })}
                    maxLength={60}
                  />
                  <TextAreaField
                    label="Description"
                    value={item.body}
                    onChange={(body) => update(index, { body })}
                    maxLength={240}
                    rows={2}
                  />
                </div>
                <div className="flex gap-1 sm:flex-col">
                  <Tooltip label="Move earlier">
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => move(index, -1)}
                      disabled={index === 0}
                      aria-label={`Move highlight ${index + 1} earlier`}
                    >
                      <ArrowUp aria-hidden />
                    </Button>
                  </Tooltip>
                  <Tooltip label="Move later">
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => move(index, 1)}
                      disabled={index === value.length - 1}
                      aria-label={`Move highlight ${index + 1} later`}
                    >
                      <ArrowDown aria-hidden />
                    </Button>
                  </Tooltip>
                  <Tooltip label="Remove">
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => onChange(value.filter((_, i) => i !== index))}
                      aria-label={`Remove highlight ${index + 1}`}
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  </Tooltip>
                </div>
              </div>
            </li>
          ))}
        </ol>
      )}
      {error ? (
        <p role="alert" className="text-[13px] text-danger">
          {error}
        </p>
      ) : null}
      <Button
        variant="outline"
        size="sm"
        onClick={() => onChange([...value, { title: "", body: "" }])}
        disabled={value.length >= MAX_HIGHLIGHTS}
      >
        <Plus aria-hidden />
        Add a highlight
      </Button>
      {value.length >= MAX_HIGHLIGHTS ? (
        <p className="text-[13px] text-muted">The page shows up to {MAX_HIGHLIGHTS} highlights.</p>
      ) : null}
    </div>
  );
}

export function AboutSection() {
  const form = useContentForm("about");
  const { draft } = form;
  const highlights = Array.isArray(draft.highlights) ? draft.highlights : [];
  const [errors, setErrors] = React.useState<AboutErrors>({});

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const incompleteHighlight = highlights.some((h) => h.title.trim() === "" || h.body.trim() === "");
    const found = collectErrors({
      heading: rules.required(draft.heading, "Enter the page heading.") ?? rules.maxLength(draft.heading, 120, "the heading"),
      introduction:
        rules.required(draft.introduction, "Write the introduction.") ??
        rules.maxLength(draft.introduction, 1500, "the introduction"),
      story_heading: rules.maxLength(draft.story_heading, 120, "the heading"),
      story: rules.maxLength(draft.story, 4000, "the story"),
      philosophy_heading:
        draft.philosophy.trim() !== "" ? rules.required(draft.philosophy_heading, "Enter a heading for this part.") : null,
      philosophy: rules.maxLength(draft.philosophy, 2000, "this text"),
      dining_heading:
        draft.dining.trim() !== "" ? rules.required(draft.dining_heading, "Enter a heading for this part.") : null,
      dining: rules.maxLength(draft.dining, 2000, "this text"),
      highlights: incompleteHighlight ? "Give every highlight a title and a description, or remove it." : null,
    });
    setErrors(found ?? {});
    if (found) return;
    await form.save("About page saved. It is live on the website.");
  }

  return (
    <div>
      <SectionHeading
        title="About"
        description="The introduction, your story, how you host, venue highlights and the dining experience."
        viewHref="/about"
      />
      <form onSubmit={submit} noValidate className="space-y-6">
        <Card>
          <CardHeader title="Introduction" />
          <CardBody className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,20rem)]">
            <div className="space-y-4">
              <TextField
                label="Page heading"
                hint="Put *asterisks* around words to show them in gold."
                value={draft.heading}
                onChange={(heading) => form.patch({ heading })}
                error={errors.heading}
                maxLength={120}
              />
              <TextAreaField
                label="Introduction"
                value={draft.introduction}
                onChange={(introduction) => form.patch({ introduction })}
                error={errors.introduction}
                maxLength={1500}
                rows={6}
              />
            </div>
            <div className="space-y-1.5">
              <FieldCaption>Main photograph</FieldCaption>
              <ImageUpload
                value={draft.image_url}
                onChange={(url) => form.saveImage("image_url", url)}
                folder="about"
                placeholderUrl={stockImages.about}
                aspect="video"
              />
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Brand story"
            description="How the business began and what it stands for, in your own words. This part of the page stays hidden until the story is written."
          />
          <CardBody className="space-y-4">
            <TextField
              label="Heading"
              value={draft.story_heading}
              onChange={(story_heading) => form.patch({ story_heading })}
              error={errors.story_heading}
              maxLength={120}
            />
            <TextAreaField
              label="Story"
              value={draft.story}
              onChange={(story) => form.patch({ story })}
              error={errors.story}
              hint="Leave a blank line between paragraphs."
              maxLength={4000}
              rows={8}
              optional
            />
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Hospitality and dining" />
          <CardBody className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,20rem)]">
            <div className="space-y-6">
              <FormSection title="Hospitality philosophy">
                <TextField
                  label="Heading"
                  value={draft.philosophy_heading}
                  onChange={(philosophy_heading) => form.patch({ philosophy_heading })}
                  error={errors.philosophy_heading}
                  maxLength={120}
                />
                <TextAreaField
                  label="Text"
                  value={draft.philosophy}
                  onChange={(philosophy) => form.patch({ philosophy })}
                  error={errors.philosophy}
                  maxLength={2000}
                  rows={5}
                />
              </FormSection>
              <FormSection title="Dining experience">
                <TextField
                  label="Heading"
                  value={draft.dining_heading}
                  onChange={(dining_heading) => form.patch({ dining_heading })}
                  error={errors.dining_heading}
                  maxLength={120}
                />
                <TextAreaField
                  label="Text"
                  value={draft.dining}
                  onChange={(dining) => form.patch({ dining })}
                  error={errors.dining}
                  maxLength={2000}
                  rows={5}
                />
              </FormSection>
            </div>
            <div className="space-y-1.5">
              <FieldCaption>Second photograph</FieldCaption>
              <ImageUpload
                value={draft.secondary_image_url}
                onChange={(url) => form.saveImage("secondary_image_url", url)}
                folder="about"
                placeholderUrl={stockImages.aboutSecondary}
                aspect="portrait"
              />
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Venue highlights"
            description="Short points about the venue. Describe only what guests will actually find."
          />
          <CardBody>
            <HighlightsEditor
              value={highlights}
              onChange={(next) => form.patch({ highlights: next })}
              error={errors.highlights}
            />
          </CardBody>
        </Card>

        <SaveBar
          dirty={form.dirty}
          saving={form.saving}
          error={form.error ?? (Object.keys(errors).length > 0 ? "Check the highlighted fields above." : null)}
          onDiscard={() => {
            form.reset();
            setErrors({});
            form.setError(null);
          }}
        />
      </form>
    </div>
  );
}
