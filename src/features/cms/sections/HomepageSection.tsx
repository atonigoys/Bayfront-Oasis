import * as React from "react";
import { ImageUpload } from "@/components/admin/ImageUpload";
import { Card, CardBody, CardHeader } from "@/components/ui/display";
import { BRAND, stockImages } from "@/lib/constants";
import { collectErrors, FieldCaption, rules, SaveBar, SectionHeading, TextAreaField, TextField } from "../forms";
import { useContentForm } from "../useContentForm";

/** The opening of the homepage as the fields describe it. An approximation of the live layout. */
function HeroPreview({
  title,
  tagline,
  description,
  primaryLabel,
  secondaryLabel,
  imageUrl,
}: {
  title: string;
  tagline: string;
  description: string;
  primaryLabel: string;
  secondaryLabel: string;
  imageUrl: string;
}) {
  return (
    <figure>
      <div className="on-dark relative aspect-[16/10] overflow-hidden rounded-sm bg-espresso">
        <img src={imageUrl} alt="" className="absolute inset-0 size-full object-cover" />
        <div className="absolute inset-0 bg-espresso/50" aria-hidden />
        <div className="absolute inset-x-0 bottom-0 p-4 text-ivory sm:p-6">
          <img src={BRAND.wordmarkLight} alt={title} className="h-auto w-4/5 max-w-[20rem]" />
          {tagline ? <p className="mt-2 font-serif text-sm italic leading-snug sm:text-base">{tagline}</p> : null}
          {description ? (
            <p className="mt-1.5 max-w-md text-xs leading-relaxed text-ivory/85 sm:text-[13px]">{description}</p>
          ) : null}
          <div className="mt-3 flex flex-wrap gap-2 text-xs font-medium">
            {primaryLabel ? <span className="rounded-sm bg-gold px-3 py-1.5 text-espresso">{primaryLabel}</span> : null}
            {secondaryLabel ? (
              <span className="rounded-sm border border-ivory/50 px-3 py-1.5">{secondaryLabel}</span>
            ) : null}
          </div>
        </div>
      </div>
      <figcaption className="mt-2 text-xs text-muted">
        Preview of the wording over the photograph. Spacing on the live page differs with screen size.
      </figcaption>
    </figure>
  );
}

function HeroForm() {
  const form = useContentForm("home_hero");
  const { draft } = form;
  const [errors, setErrors] = React.useState<Partial<Record<"title" | "tagline" | "description" | "primary_label" | "secondary_label", string>>>({});

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const found = collectErrors({
      title: rules.required(draft.title, "Enter the name, for screen readers and search engines.") ?? rules.maxLength(draft.title, 60, "the name"),
      tagline: rules.maxLength(draft.tagline, 160, "the tagline"),
      description: rules.maxLength(draft.description, 400, "the description"),
      primary_label:
        rules.required(draft.primary_label, "Enter the wording for the first button.") ??
        rules.maxLength(draft.primary_label, 40, "the button label"),
      secondary_label:
        rules.required(draft.secondary_label, "Enter the wording for the second button.") ??
        rules.maxLength(draft.secondary_label, 40, "the button label"),
    });
    setErrors(found ?? {});
    if (found) return;
    await form.save("Homepage opening saved. It is live on the website.");
  }

  return (
    <Card>
      <CardHeader title="Opening" description="The full-screen photograph and wording visitors see first." />
      <CardBody>
        <form onSubmit={submit} noValidate className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] xl:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
          <div className="space-y-4">
            <TextField
              label="Name"
              hint="The name is shown as the Bayfront-Oasis lettering. This text is what screen readers and search engines read in its place."
              value={draft.title}
              onChange={(title) => form.patch({ title })}
              error={errors.title}
              maxLength={60}
            />
            <TextField
              label="Headline"
              hint="The large line on the photograph. Put *asterisks* around words to show them in gold."
              value={draft.tagline}
              onChange={(tagline) => form.patch({ tagline })}
              error={errors.tagline}
              maxLength={160}
              optional
            />
            <TextAreaField
              label="Description"
              value={draft.description}
              onChange={(description) => form.patch({ description })}
              error={errors.description}
              maxLength={400}
              rows={3}
              optional
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField
                label="First button"
                value={draft.primary_label}
                onChange={(primary_label) => form.patch({ primary_label })}
                error={errors.primary_label}
                hint="Leads to the venue and events."
                maxLength={40}
              />
              <TextField
                label="Second button"
                value={draft.secondary_label}
                onChange={(secondary_label) => form.patch({ secondary_label })}
                error={errors.secondary_label}
                hint="Leads to the reservation form."
                maxLength={40}
              />
            </div>
            <SaveBar
              dirty={form.dirty}
              saving={form.saving}
              error={form.error}
              onDiscard={() => {
                form.reset();
                setErrors({});
                form.setError(null);
              }}
            />
          </div>

          <div className="space-y-5">
            <HeroPreview
              title={draft.title}
              tagline={draft.tagline}
              description={draft.description}
              primaryLabel={draft.primary_label}
              secondaryLabel={draft.secondary_label}
              imageUrl={draft.image_url || stockImages.hero}
            />
            <div className="space-y-1.5">
              <FieldCaption>Photograph</FieldCaption>
              <ImageUpload
                value={draft.image_url}
                onChange={(url) => form.saveImage("image_url", url)}
                folder="hero"
                placeholderUrl={stockImages.hero}
                aspect="wide"
                maxDimension={2800}
              />
              <p className="text-[13px] leading-snug text-muted">
                A wide photograph of the venue works best, with a calm area in the lower half for the wording. Image
                changes are saved as soon as the upload finishes.
              </p>
            </div>
          </div>
        </form>
      </CardBody>
    </Card>
  );
}

function IntroForm() {
  const form = useContentForm("home_intro");
  const { draft } = form;
  const [errors, setErrors] = React.useState<Partial<Record<"heading" | "body", string>>>({});

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const found = collectErrors({
      heading: rules.required(draft.heading, "Enter a heading.") ?? rules.maxLength(draft.heading, 160, "the heading"),
      body: rules.required(draft.body, "Write a short introduction.") ?? rules.maxLength(draft.body, 900, "the introduction"),
    });
    setErrors(found ?? {});
    if (found) return;
    await form.save("Introduction saved. It is live on the website.");
  }

  return (
    <Card>
      <CardHeader title="Business introduction" description="The short welcome that follows the opening photograph." />
      <CardBody>
        <form onSubmit={submit} noValidate className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] xl:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
          <div className="space-y-4">
            <TextAreaField
              label="Heading"
              hint="Put *asterisks* around words to show them in gold."
              value={draft.heading}
              onChange={(heading) => form.patch({ heading })}
              error={errors.heading}
              maxLength={160}
              rows={2}
            />
            <TextAreaField
              label="Introduction"
              value={draft.body}
              onChange={(body) => form.patch({ body })}
              error={errors.body}
              maxLength={900}
              rows={5}
            />
            <SaveBar
              dirty={form.dirty}
              saving={form.saving}
              error={form.error}
              onDiscard={() => {
                form.reset();
                setErrors({});
                form.setError(null);
              }}
            />
          </div>
          <div className="space-y-1.5">
            <FieldCaption>Photograph</FieldCaption>
            <ImageUpload
              value={draft.image_url}
              onChange={(url) => form.saveImage("image_url", url)}
              folder="home"
              placeholderUrl={stockImages.intro}
              aspect="video"
            />
          </div>
        </form>
      </CardBody>
    </Card>
  );
}

export function HomepageSection() {
  return (
    <div>
      <SectionHeading
        title="Homepage"
        description="The opening photograph and wording, and the introduction beneath it."
        viewHref="/"
      />
      <div className="space-y-6">
        <HeroForm />
        <IntroForm />
      </div>
    </div>
  );
}
