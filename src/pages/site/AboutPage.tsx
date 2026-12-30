import { Link } from "react-router";
import { useHasGallery, useHasMenu } from "@/components/site/content";
import { accent, ContentNotice, PageHero, paragraphs, Photo, ReserveBand, Reveal, TextLink } from "@/components/site/parts";
import { Button } from "@/components/ui/button";
import { useSiteContent } from "@/features/content/api";
import { usePageMeta } from "@/hooks/usePageMeta";
import { stockImages } from "@/lib/constants";

const sectionHeading = "display text-[clamp(1.9rem,3.8vw,3.1rem)]";

export default function AboutPage() {
  const { content } = useSiteContent();
  const about = content.about;
  usePageMeta({ title: "About", description: about.introduction });
  const hasMenu = useHasMenu();
  const hasGallery = useHasGallery();
  const story = paragraphs(about.story);
  const philosophy = paragraphs(about.philosophy);
  const dining = paragraphs(about.dining);
  const highlights = (Array.isArray(about.highlights) ? about.highlights : []).filter(
    (item) => item && (item.title?.trim() || item.body?.trim()),
  );

  return (
    <>
      <PageHero heading={about.heading} body={about.introduction} image={about.image_url || stockImages.about} />
      <ContentNotice />

      {story.length > 0 ? (
        <section className="container-site grid gap-8 py-20 lg:grid-cols-12 lg:gap-16 lg:py-28">
          <Reveal className="lg:col-span-4">
            <h2 className={`${sectionHeading} text-espresso`}>{accent(about.story_heading)}</h2>
          </Reveal>
          <Reveal className="space-y-5 lg:col-span-7 lg:col-start-6" delay={100}>
            {story.map((paragraph, index) => (
              <p
                key={index}
                className={
                  index === 0
                    ? "font-serif text-2xl leading-relaxed text-espresso"
                    : "text-lg leading-relaxed text-muted"
                }
              >
                {paragraph}
              </p>
            ))}
          </Reveal>
        </section>
      ) : null}

      {philosophy.length > 0 ? (
        <section className={story.length > 0 ? "bg-sand" : ""}>
          <div className="container-site grid items-center gap-12 py-20 lg:grid-cols-12 lg:gap-16 lg:py-28">
            <Reveal className="lg:col-span-5">
              <Photo src={about.secondary_image_url || stockImages.aboutSecondary} alt="" ratio="aspect-[4/5]" />
            </Reveal>
            <Reveal className="lg:col-span-6 lg:col-start-7" delay={100}>
              <h2 className={`${sectionHeading} text-espresso`}>{accent(about.philosophy_heading)}</h2>
              <div className="mt-6 space-y-5">
                {philosophy.map((paragraph, index) => (
                  <p key={index} className="max-w-[54ch] text-lg leading-relaxed text-muted">
                    {paragraph}
                  </p>
                ))}
              </div>
            </Reveal>
          </div>
        </section>
      ) : null}

      {highlights.length > 0 ? (
        <section className="container-site grid gap-10 py-20 lg:grid-cols-12 lg:gap-16 lg:py-28">
          <Reveal className="lg:col-span-4">
            <h2 className={`${sectionHeading} text-espresso`}>What you will find here</h2>
            {hasGallery ? (
              <p className="mt-6">
                <TextLink to="/gallery">See the gallery</TextLink>
              </p>
            ) : null}
          </Reveal>
          <Reveal className="lg:col-span-7 lg:col-start-6" delay={100}>
            <dl className="border-t border-line-strong">
              {highlights.map((item, index) => (
                <div
                  key={`${item.title}-${index}`}
                  className="grid gap-x-10 gap-y-2 border-b border-line-strong py-6 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]"
                >
                  <dt className="font-serif text-2xl leading-tight text-espresso">{item.title}</dt>
                  <dd className="text-base leading-relaxed text-muted">{item.body}</dd>
                </div>
              ))}
            </dl>
          </Reveal>
        </section>
      ) : null}

      {dining.length > 0 ? (
        <section className="bg-espresso text-ivory">
          <div className="container-site grid items-center gap-12 py-20 lg:grid-cols-12 lg:gap-16 lg:py-28">
            <Reveal className="lg:col-span-6 lg:order-2 lg:col-start-7">
              <Photo src={content.dining_intro.image_url || stockImages.bar} alt="" ratio="aspect-[4/3]" className="bg-walnut" />
            </Reveal>
            <Reveal className="lg:col-span-5 lg:order-1" delay={100}>
              <h2 className={`${sectionHeading} text-ivory`}>{accent(about.dining_heading, "dark")}</h2>
              <div className="mt-6 space-y-5">
                {dining.map((paragraph, index) => (
                  <p key={index} className="max-w-[50ch] text-lg leading-relaxed text-ivory/80">
                    {paragraph}
                  </p>
                ))}
              </div>
              {hasMenu ? (
                <div className="mt-9">
                  <Button asChild variant="gold" size="lg">
                    <Link to="/dining">See Our Menu</Link>
                  </Button>
                </div>
              ) : null}
            </Reveal>
          </div>
        </section>
      ) : null}

      <ReserveBand image={stockImages.shore} />
    </>
  );
}
