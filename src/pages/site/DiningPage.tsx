import { Link } from "react-router";
import {
  ContentNotice,
  PageIntro,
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
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { stockImages } from "@/lib/constants";
import { formatPeso } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { Product } from "@/types/domain";

function categoryAnchor(category: MenuCategory): string {
  return `menu-${category.id}`;
}

function MenuItem({ product }: { product: Product }) {
  const price = Number(product.price);
  return (
    <li className="flex gap-5 border-b border-line py-6">
      {product.image_url ? (
        <Photo
          src={product.image_url}
          alt={product.name}
          ratio="aspect-square"
          className={cn("w-24 shrink-0 sm:w-28", !product.is_available && "opacity-60")}
        />
      ) : null}
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-5">
          <h4 className={cn("font-serif text-[1.35rem] leading-snug", product.is_available ? "text-espresso" : "text-muted")}>
            {product.name}
            {product.is_sample ? <SampleBadge className="ml-2.5 align-middle font-sans" /> : null}
          </h4>
          <p className={cn("shrink-0 text-base", product.is_available ? "text-charcoal" : "text-muted")}>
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
  useDocumentTitle("Restaurant and bar");
  const { content } = useSiteContent();
  const menu = useMenu({ publicOnly: true });
  const categories = (menu.data ?? []).filter((category) => category.products.length > 0);

  function jumpTo(category: MenuCategory) {
    document.getElementById(categoryAnchor(category))?.scrollIntoView({ block: "start" });
  }

  return (
    <>
      <ContentNotice />
      <PageIntro heading={content.dining_intro.heading} body={content.dining_intro.body}>
        <div className="mt-8">
          <Button asChild size="lg">
            <Link to="/reserve?type=dining">Reserve a table</Link>
          </Button>
        </div>
      </PageIntro>

      <div className="container-site">
        <Photo
          src={content.dining_intro.image_url || stockImages.diningSpread}
          alt=""
          ratio="aspect-[3/2] lg:aspect-[21/9]"
          priority
        />
      </div>

      <section className="container-site py-16 lg:py-24" aria-labelledby="menu-heading">
        <h2 id="menu-heading" className="sr-only">
          Menu
        </h2>
        {menu.isPending ? (
          <SectionLoading label="Loading the menu" />
        ) : menu.isError ? (
          <SectionError error={menu.error} onRetry={() => void menu.refetch()} title="The menu could not be loaded" />
        ) : categories.length === 0 ? (
          <QuietNote
            title="Our menu is being prepared"
            action={
              <Button asChild size="lg">
                <Link to="/reserve?type=dining">Reserve a table</Link>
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
                        className="rounded-sm px-2.5 py-1.5 text-left text-[15px] text-charcoal transition-colors hover:bg-sand hover:text-gold-deep"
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
                      className="display text-[clamp(1.9rem,3.6vw,2.9rem)] text-espresso"
                    >
                      {category.name}
                    </h3>
                    {category.description ? (
                      <p className="mt-3 max-w-[56ch] text-base leading-relaxed text-muted">{category.description}</p>
                    ) : null}
                    <ul className="mt-5 grid gap-x-14 border-t border-line xl:grid-cols-2">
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
      </section>

      <ReserveBand
        heading="A table by the bay."
        body="Send a table request with your date, time and number of guests. It stays pending until our team confirms it."
        actionLabel="Reserve a table"
        to="/reserve?type=dining"
        image={stockImages.dining}
      />
    </>
  );
}
