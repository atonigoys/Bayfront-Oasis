import { Link } from "react-router";
import { actions } from "@/components/site/content";
import {
  accent,
  ContentNotice,
  PageHero,
  paragraphs,
  Photo,
  QuietNote,
  ReserveBand,
  Reveal,
  SectionError,
  SectionLoading,
} from "@/components/site/parts";
import { Button } from "@/components/ui/button";
import { SampleBadge } from "@/components/ui/display";
import { type MenuCategory, useMenu, useSiteContent } from "@/features/content/api";
import { usePageMeta } from "@/hooks/usePageMeta";
import { pageHeads } from "@/lib/seo";
import { diningTableImage, firstUnused, stockImages, waterfrontTablesImage } from "@/lib/constants";
import { formatPeso } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { Product } from "@/types/domain";

/** Section headings on this page, set like those on the home page. */
const sectionHeading = "display font-light tracking-[-0.015em] text-[clamp(2.1rem,4.6vw,3.9rem)]";

function categoryAnchor(category: MenuCategory): string {
  return `menu-${category.id}`;
}

function MenuItem({ product }: { product: Product }) {
  const price = Number(product.price);
  return (
    <li className="flex gap-5 border-b border-line-strong py-7">
      {product.image_url ? (
        <Photo
          src={product.image_url}
          alt={product.name}
          ratio="aspect-square"
          sizes="112px"
          className={cn("w-24 shrink-0 sm:w-28", !product.is_available && "opacity-60")}
        />
      ) : null}
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-5">
          <h4 className={cn("font-serif text-[1.45rem] font-light leading-snug", product.is_available ? "text-espresso" : "text-muted")}>
            {product.name}
            {product.is_sample ? <SampleBadge className="ml-2.5 align-middle font-sans" /> : null}
          </h4>
          <p className={cn("tnum shrink-0 font-serif text-xl", product.is_available ? "text-gold-deep" : "text-muted")}>
            {formatPeso(price, { whole: Number.isInteger(price) })}
          </p>
        </div>
        {product.description ? (
          <p className="mt-1.5 max-w-[52ch] text-[15px] leading-relaxed text-muted">{product.description}</p>
        ) : null}
        {!product.is_available ? (
          <p className="mt-2 text-[13px] font-medium text-warning">Not available today</p>
        ) : null}
      </div>
    </li>
  );
}

export default function DiningPage() {
  const { content, photo, isPending } = useSiteContent();
  usePageMeta(pageHeads.dining(content));
  const banner = photo(content.dining_intro.image_url, stockImages.diningSpread);
  // The picture beside the words is the table laid in the garden. If that is the photograph
  // chosen for the banner above, the tables by the water are shown here instead, so the page
  // never carries the same photograph twice. Not known until the page copy has arrived.
  const beside = isPending ? null : firstUnused([diningTableImage, waterfrontTablesImage], [banner]);
  const menu = useMenu({ publicOnly: true });
  const categories = (menu.data ?? []).filter((category) => category.products.length > 0);
  // The words about the restaurant that are written for the About page; shown here too, ahead of the menu.
  const atTheTable = paragraphs(content.about.dining);

  function jumpTo(category: MenuCategory) {
    document.getElementById(categoryAnchor(category))?.scrollIntoView({ block: "start" });
  }

  return (
    <>
      <PageHero
        heading={content.dining_intro.heading}
        body={content.dining_intro.body}
        image={banner}
      >
        <div className="mt-8 flex flex-wrap gap-3">
          <Button asChild variant="gold" size="lg">
            <Link to={actions.table.to}>{actions.table.label}</Link>
          </Button>
          {categories.length > 0 ? (
            <Button asChild variant="outline-light" size="lg">
              <a href="#menu">See Our Menu</a>
            </Button>
          ) : null}
        </div>
      </PageHero>
      <ContentNotice />

      {atTheTable.length > 0 ? (
        <section className="container-site grid items-center gap-14 py-24 lg:grid-cols-12 lg:gap-16 lg:py-40">
          <Reveal className="lg:col-span-5">
            <h2 className={cn(sectionHeading, "text-espresso")}>{accent(content.about.dining_heading)}</h2>
            <div className="mt-8 space-y-5">
              {atTheTable.map((paragraph, index) => (
                <p key={index} className="max-w-[48ch] text-lg leading-[1.75] text-muted lg:text-[1.1875rem]">
                  {paragraph}
                </p>
              ))}
            </div>
          </Reveal>
          <Reveal className="relative pb-10 sm:pb-0 lg:col-span-6 lg:col-start-7" delay={120}>
            <Photo
              src={beside}
              alt={
                beside === diningTableImage
                  ? "A long table laid for a celebration in the garden at Bayfront Oasis"
                  : "Tables set out by the water at Bayfront Oasis"
              }
              ratio="aspect-[4/3]"
              sizes="(min-width: 1024px) 43vw, 100vw"
              className="shadow-[0_40px_70px_-45px_rgb(40_21_9/0.55)] sm:ml-[14%]"
            />
            <Photo
              src="/images/venue/venue-bamboo-bar-night.webp"
              alt="The bamboo bar lit up in the evening"
              ratio="aspect-[4/5]"
              sizes="(min-width: 1024px) 17vw, 40vw"
              className="absolute bottom-0 left-0 w-[40%] border-[8px] border-ivory sm:-bottom-12 sm:w-[34%] sm:border-[10px]"
            />
          </Reveal>
        </section>
      ) : null}

      <section id="menu" className="scroll-mt-[var(--header-h)] bg-sand" aria-labelledby="menu-heading">
        <div className="container-site py-24 lg:py-36">
        <h2 id="menu-heading" className={cn(sectionHeading, "mb-12 text-espresso lg:mb-16", categories.length === 0 && "sr-only")}>
          Our Menu
        </h2>
        {menu.isPending ? (
          <SectionLoading label="Loading the menu" />
        ) : menu.isError ? (
          <SectionError error={menu.error} onRetry={() => void menu.refetch()} title="The menu could not be loaded" />
        ) : categories.length === 0 ? (
          <QuietNote
            title="Our menu is being prepared"
            action={
              <Button asChild variant="gold" size="lg">
                <Link to={actions.table.to}>{actions.table.label}</Link>
              </Button>
            }
          >
            Dishes and drinks will be listed here with their prices. You can still reserve a table now, and ask our team
            about the menu when they confirm.
          </QuietNote>
        ) : (
          <div className="grid gap-x-16 gap-y-10 lg:grid-cols-[13rem_minmax(0,1fr)]">
            {categories.length > 1 ? (
              <nav aria-label="Menu categories" className="lg:sticky lg:top-[calc(var(--header-h)+2rem)] lg:self-start">
                <ul className="-mx-1 flex gap-x-1 gap-y-1 overflow-x-auto pb-2 lg:flex-col lg:overflow-visible lg:pb-0">
                  {categories.map((category) => (
                    <li key={category.id} className="shrink-0">
                      <button
                        type="button"
                        onClick={() => jumpTo(category)}
                        className="flex min-h-11 items-center rounded-sm px-3 text-left text-[15px] text-charcoal transition-colors hover:bg-beige hover:text-gold-deep"
                      >
                        {category.name}
                      </button>
                    </li>
                  ))}
                </ul>
              </nav>
            ) : null}
            <div className={cn("space-y-16", categories.length === 1 && "lg:col-span-2")}>
              {categories.map((category) => (
                <Reveal key={category.id}>
                  <section
                    id={categoryAnchor(category)}
                    aria-labelledby={`${categoryAnchor(category)}-title`}
                    className="scroll-mt-[calc(var(--header-h)+1.5rem)]"
                  >
                    <h3
                      id={`${categoryAnchor(category)}-title`}
                      className="display text-[clamp(1.75rem,3.2vw,2.6rem)] font-light tracking-[-0.01em] text-espresso"
                    >
                      {category.name}
                    </h3>
                    {category.description ? (
                      <p className="mt-3 max-w-[56ch] text-base leading-relaxed text-muted">{category.description}</p>
                    ) : null}
                    <ul className="mt-6 grid gap-x-14 border-t border-line-strong xl:grid-cols-2">
                      {category.products.map((product) => (
                        <MenuItem key={product.id} product={product} />
                      ))}
                    </ul>
                  </section>
                </Reveal>
              ))}
            </div>
          </div>
        )}
        </div>
      </section>

      <ReserveBand
        heading="A table by the bay."
        body="Tell us the date, the time and how many are coming."
        image="/images/venue/venue-lounge-night.webp"
      />
    </>
  );
}
