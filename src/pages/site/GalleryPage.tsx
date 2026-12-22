import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import * as React from "react";
import { Link } from "react-router";
import {
  ContentNotice,
  PageIntro,
  QuietNote,
  ReserveBand,
  SectionError,
  SectionLoading,
  TextLink,
} from "@/components/site/parts";
import { Button } from "@/components/ui/button";
import { useGallery, useSiteContent } from "@/features/content/api";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { galleryCategories, galleryCategoryLabels, stockImages } from "@/lib/constants";
import { cn } from "@/lib/utils";
import type { GalleryCategory, GalleryImage } from "@/types/domain";

type Filter = GalleryCategory | "all";

function describe(image: GalleryImage): string {
  return image.caption?.trim() || `${galleryCategoryLabels[image.category] ?? "Gallery"} photograph`;
}

/** Full-screen viewer. Left and right arrows move between photographs; Escape closes. */
function Lightbox({
  images,
  index,
  onIndexChange,
  onClose,
}: {
  images: GalleryImage[];
  index: number | null;
  onIndexChange: (index: number) => void;
  onClose: () => void;
}) {
  const open = index !== null && index < images.length;
  const current = open ? images[index] : null;
  const count = images.length;

  function step(delta: number) {
    if (index === null || count < 2) return;
    onIndexChange((index + delta + count) % count);
  }

  return (
    <DialogPrimitive.Root open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-espresso-deep/95 data-[state=open]:animate-fade-in data-[state=closed]:animate-fade-out" />
        <DialogPrimitive.Content
          className="fixed inset-0 z-50 flex flex-col text-ivory outline-none data-[state=open]:animate-fade-in"
          aria-describedby={undefined}
          onKeyDown={(event) => {
            if (event.key === "ArrowRight") {
              event.preventDefault();
              step(1);
            } else if (event.key === "ArrowLeft") {
              event.preventDefault();
              step(-1);
            }
          }}
        >
          <div className="flex shrink-0 items-center justify-between gap-4 px-4 py-3 sm:px-6">
            <DialogPrimitive.Title className="text-sm text-ivory/75">
              {index !== null ? `Photograph ${index + 1} of ${count}` : "Photograph"}
            </DialogPrimitive.Title>
            <DialogPrimitive.Close
              className="grid size-10 place-items-center rounded-sm text-ivory/80 transition-colors hover:bg-ivory/10 hover:text-ivory"
              aria-label="Close the viewer"
            >
              <X className="size-5" aria-hidden />
            </DialogPrimitive.Close>
          </div>

          <div className="relative flex min-h-0 flex-1 items-center justify-center px-4 sm:px-16">
            {current ? (
              <img
                key={current.id}
                src={current.image_url}
                alt={describe(current)}
                className="max-h-full max-w-full animate-fade-in object-contain"
              />
            ) : null}
            {count > 1 ? (
              <>
                <button
                  type="button"
                  onClick={() => step(-1)}
                  className="absolute left-1 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-sm bg-espresso-deep/50 text-ivory transition-colors hover:bg-ivory/15 sm:left-3"
                  aria-label="Previous photograph"
                >
                  <ChevronLeft className="size-6" aria-hidden />
                </button>
                <button
                  type="button"
                  onClick={() => step(1)}
                  className="absolute right-1 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-sm bg-espresso-deep/50 text-ivory transition-colors hover:bg-ivory/15 sm:right-3"
                  aria-label="Next photograph"
                >
                  <ChevronRight className="size-6" aria-hidden />
                </button>
              </>
            ) : null}
          </div>

          <div className="shrink-0 px-4 py-4 text-center sm:px-6" aria-live="polite">
            {current ? (
              <>
                {current.caption?.trim() ? <p className="text-base text-ivory">{current.caption.trim()}</p> : null}
                <p className="mt-0.5 text-[13px] text-ivory/65">
                  {galleryCategoryLabels[current.category] ?? ""}
                  {current.is_sample ? " · Sample image" : ""}
                </p>
              </>
            ) : null}
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

export default function GalleryPage() {
  useDocumentTitle("Gallery");
  const { content } = useSiteContent();
  const gallery = useGallery({ publishedOnly: true });
  const [filter, setFilter] = React.useState<Filter>("all");
  const [viewing, setViewing] = React.useState<number | null>(null);

  const images = gallery.data ?? [];
  const available = galleryCategories.filter((category) => images.some((image) => image.category === category));
  const activeFilter: Filter = filter !== "all" && !available.includes(filter) ? "all" : filter;
  const shown = activeFilter === "all" ? images : images.filter((image) => image.category === activeFilter);

  const filters: { value: Filter; label: string; count: number }[] = [
    { value: "all", label: "All", count: images.length },
    ...available.map((category) => ({
      value: category as Filter,
      label: galleryCategoryLabels[category],
      count: images.filter((image) => image.category === category).length,
    })),
  ];

  return (
    <>
      <ContentNotice />
      <PageIntro heading={content.gallery_intro.heading} body={content.gallery_intro.body} />

      <section className="container-site pb-20 lg:pb-28" aria-label="Photographs">
        {gallery.isPending ? (
          <SectionLoading label="Loading the gallery" />
        ) : gallery.isError ? (
          <SectionError error={gallery.error} onRetry={() => void gallery.refetch()} title="The gallery could not be loaded" />
        ) : images.length === 0 ? (
          <QuietNote
            title="Our gallery is being prepared"
            action={
              <>
                <Button asChild size="lg">
                  <Link to="/reserve">Make a reservation</Link>
                </Button>
                <TextLink to="/events">Events and celebrations</TextLink>
              </>
            }
          >
            Photographs of the waterfront, the restaurant and the celebrations held here will be shown on this page.
          </QuietNote>
        ) : (
          <>
            {available.length > 1 ? (
              <div role="group" aria-label="Filter photographs" className="-mx-1 flex flex-wrap gap-1">
                {filters.map((option) => {
                  const pressed = option.value === activeFilter;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={pressed}
                      onClick={() => {
                        setFilter(option.value);
                        setViewing(null);
                      }}
                      className={cn(
                        "rounded-sm px-3 py-2 text-[15px] transition-colors",
                        pressed ? "bg-espresso text-ivory" : "text-charcoal hover:bg-sand",
                      )}
                    >
                      {option.label}
                      <span className={cn("ml-2 text-[13px]", pressed ? "text-ivory/70" : "text-faint")}>{option.count}</span>
                    </button>
                  );
                })}
              </div>
            ) : null}

            <ul className={cn("columns-1 gap-4 sm:columns-2 lg:columns-3", available.length > 1 && "mt-8")}>
              {shown.map((image, index) => (
                <li key={image.id} className="mb-4 break-inside-avoid">
                  <button
                    type="button"
                    onClick={() => setViewing(index)}
                    className="group block w-full overflow-hidden bg-beige text-left"
                    aria-label={`View larger: ${describe(image)}`}
                  >
                    <img
                      src={image.image_url}
                      alt=""
                      width={image.width ?? undefined}
                      height={image.height ?? undefined}
                      loading={index < 3 ? "eager" : "lazy"}
                      decoding="async"
                      style={image.width && image.height ? { aspectRatio: `${image.width} / ${image.height}` } : undefined}
                      className="h-auto w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.025]"
                    />
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <Lightbox images={shown} index={viewing} onIndexChange={setViewing} onClose={() => setViewing(null)} />

      <ReserveBand image={stockImages.bayMorning} />
    </>
  );
}
