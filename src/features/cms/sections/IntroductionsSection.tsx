import { ExternalLink } from "lucide-react";
import * as React from "react";
import { ImageUpload } from "@/components/admin/ImageUpload";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/display";
import { stockImages } from "@/lib/constants";
import { collectErrors, FieldCaption, rules, SaveBar, SectionHeading, TextAreaField, TextField } from "../forms";
import { useContentForm } from "../useContentForm";

type IntroKey = "events_intro" | "dining_intro" | "gallery_intro" | "contact_intro";

interface IntroConfig {
  key: IntroKey;
  title: string;
  description: string;
  href: string;
  /** Bundled placeholder for pages whose introduction carries a photograph. */
  placeholder?: string;
}

const intros: IntroConfig[] = [
  {
    key: "events_intro",
    title: "Events page",
    description: "Opens the Events and Celebrations page, above the kinds of occasion you host.",
    href: "/events",
  },
  {
    key: "dining_intro",
    title: "Dining page",
    description: "Opens the Restaurant and Dining page, above the menu.",
    href: "/dining",
    placeholder: stockImages.dining,
  },
  {
    key: "gallery_intro",
    title: "Gallery page",
    description: "Opens the Gallery page, above the photographs.",
    href: "/gallery",
  },
  {
    key: "contact_intro",
    title: "Contact page",
    description: "Opens the Contact page, above your contact details.",
    href: "/contact",
  },
];

function IntroForm({ config }: { config: IntroConfig }) {
  const form = useContentForm(config.key);
  const { draft } = form;
  const [errors, setErrors] = React.useState<Partial<Record<"heading" | "body", string>>>({});

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const found = collectErrors({
      heading: rules.required(draft.heading, "Enter a heading.") ?? rules.maxLength(draft.heading, 120, "the heading"),
      body: rules.maxLength(draft.body, 900, "the introduction"),
    });
    setErrors(found ?? {});
    if (found) return;
    await form.save(`${config.title} introduction saved. It is live on the website.`);
  }

  const fields = (
    <div className="space-y-4">
      <TextField
        label="Heading"
        hint="Put *asterisks* around words to show them in gold."
        value={draft.heading}
        onChange={(heading) => form.patch({ heading })}
        error={errors.heading}
        maxLength={120}
      />
      <TextAreaField
        label="Introduction"
        value={draft.body}
        onChange={(body) => form.patch({ body })}
        error={errors.body}
        maxLength={900}
        rows={4}
        optional
      />
      {config.key === "dining_intro" ? (
        <TextAreaField
          label="Home page text"
          hint="Shown in the dining section of the home page. Leave empty to use the introduction above."
          value={draft.home_body ?? ""}
          onChange={(home_body) => form.patch({ home_body })}
          maxLength={400}
          rows={3}
          optional
        />
      ) : null}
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
  );

  return (
    <Card>
      <CardHeader
        title={config.title}
        description={config.description}
        action={
          <Button asChild variant="ghost" size="sm">
            <a href={config.href} target="_blank" rel="noopener">
              <ExternalLink aria-hidden />
              View page
            </a>
          </Button>
        }
      />
      <CardBody>
        <form onSubmit={submit} noValidate>
          {config.placeholder ? (
            <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,20rem)]">
              {fields}
              <div className="space-y-1.5">
                <FieldCaption>Photograph</FieldCaption>
                <ImageUpload
                  value={draft.image_url ?? null}
                  onChange={(url) => form.saveImage("image_url", url)}
                  folder="pages"
                  placeholderUrl={config.placeholder}
                  aspect="video"
                />
              </div>
            </div>
          ) : (
            fields
          )}
        </form>
      </CardBody>
    </Card>
  );
}

export function IntroductionsSection() {
  return (
    <div>
      <SectionHeading
        title="Section introductions"
        description="The heading and opening lines of the Events, Dining, Gallery and Contact pages."
      />
      <div className="space-y-6">
        {intros.map((config) => (
          <IntroForm key={config.key} config={config} />
        ))}
      </div>
    </div>
  );
}
