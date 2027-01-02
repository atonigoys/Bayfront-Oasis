import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import * as React from "react";
import { ContentNotice, PageHero, QuietNote, ReserveBand, SectionError } from "@/components/site/parts";
import { useGallery, useSiteContent } from "@/features/content/api";
import { usePageMeta } from "@/hooks/usePageMeta";
import { galleryLead, pageHeads } from "@/lib/seo";
import { galleryBannerSlides, galleryCategories, galleryCategoryLabels } from "@/lib/constants";
import { responsiveImage } from "@/lib/responsive";
import { cn } from "@/lib/utils";
import type { GalleryCategory, GalleryImage } from "@/types/domain";

type Filter = GalleryCategory | "all";

function describe(image: GalleryImage): string {
  return image.caption?.trim() || `${galleryCategoryLabels[image.category] ?? "Gallery"} photograph`;
}

type FrameShape = "feature" | "tall" | "wide" | "single";

const frameClass: Record<FrameShape, string> = {
  feature: "col-span-2 row-span-2",
  tall: "row-span-2",
  wide: "col-span-2",
  single: "",
};

/** How wide a photograph in each frame is shown: half the page or a quarter of it on a laptop, all or half of it on a phone. */
const frameSizes: Record<FrameShape, string> = {
  feature: "(min-width: 1024px) 50vw, 100vw",
  wide: "(min-width: 1024px) 50vw, 100vw",
  tall: "(min-width: 1024px) 25vw, 50vw",
  single: "(min-width: 1024px) 25vw, 50vw",
};

const gridClass =
  "grid grid-flow-dense auto-rows-[10.5rem] grid-cols-2 gap-2.5 sm:auto-rows-[14rem] sm:gap-4 lg:auto-rows-[17rem] lg:grid-cols-4 lg:gap-5";

/** The repeating arrangement: one large photograph, then a mix of tall, wide and small ones. */
const framePattern: FrameShape[] = ["feature", "single", "tall", "single", "single", "wide", "single"];

/** A frame for each photograph. Where its proportions are known, an upright one is never forced into a wide frame, or the reverse. */
function frameFor(image: GalleryImage, index: number): FrameShape {
  const shape = framePattern[index % framePattern.length];
  if (!image.width || !image.height) return shape;
  const upright = image.height > image.width * 1.15;
  const landscape = image.width > image.height * 1.15;
  if (shape === "wide" && upright) return "tall";
  if (shape === "tall" && landscape) return "single";
  return shape;
}

/** Columns and rows each frame spans. */
const frameSpan: Record<FrameShape, [number, number]> = { feature: [2, 2], tall: [1, 2], wide: [2, 1], single: [1, 1] };

/**
 * Lays the frames out the way the grid does (each one in the first gap it fits) and counts
 * the cells left empty above the last row used.
 */
function gapsIn(shapes: FrameShape[], columns: number): number {
  const rows: boolean[][] = [];
  let used = 0;
  for (const shape of shapes) {
    const [wide, tall] = [Math.min(frameSpan[shape][0], columns), frameSpan[shape][1]];
    used += wide * tall;
    for (let row = 0, placed = false; !placed; row += 1) {
      for (let column = 0; column + wide <= columns && !placed; column += 1) {
        let free = true;
        for (let r = row; r < row + tall && free; r += 1) {
          for (let c = column; c < column + wide && free; c += 1) free = !rows[r]?.[c];
        }
        if (!free) continue;
        for (let r = row; r < row + tall; r += 1) {
          rows[r] ??= [];
          for (let c = column; c < column + wide; c += 1) rows[r][c] = true;
        }
        placed = true;
      }
    }
  }
  return rows.length * columns - used;
}

/** Empty cells on a laptop (four columns) and on a phone (two). */
function gaps(shapes: FrameShape[]): number {
  return gapsIn(shapes, 4) + gapsIn(shapes, 2);
}

const frameShapes: FrameShape[] = ["feature", "tall", "wide", "single"];

/**
 * The frames for a set of photographs, adjusted so the grid ends on a full row and is not left
 * with a hole: one frame at a time is changed to whichever shape leaves the fewest empty cells,
 * working back from the end. Upright photographs are never put in a wide frame, or the reverse.
 */
function framesFor(images: GalleryImage[]): FrameShape[] {
  const shapes = images.map(frameFor);
  for (let pass = 0; pass < 6 && gaps(shapes) > 0; pass += 1) {
    let best: { index: number; shape: FrameShape; left: number } | null = null;
    for (let index = shapes.length - 1; index >= 0; index -= 1) {
      const image = images[index];
      const upright = Boolean(image.width && image.height && image.height > image.width * 1.15);
      const landscape = Boolean(image.width && image.height && image.width > image.height * 1.15);
      for (const shape of frameShapes) {
        if (shape === shapes[index] || (shape === "wide" && upright) || (shape === "tall" && landscape)) continue;
        const trial = [...shapes];
        trial[index] = shape;
        const left = gaps(trial);
        if (!best || left < best.left) best = { index, shape, left };
      }
    }
    if (!best || best.left >= gaps(shapes)) break;
    shapes[best.index] = best.shape;
  }
  return shapes;
}
/**
 * Holds the place of the filters and the first photographs while the gallery is on its way, in
 * the same grid, so the page below does not jump when they arrive.
 */
function GallerySkeleton() {
  return (
    <div role="status" aria-label="Loading the gallery">
      <div className="h-12 border-b border-line-strong" aria-hidden />
      <ul className={cn(gridClass, "mt-10 lg:mt-12")} aria-hidden>
        {framePattern.map((shape, index) => (
          <li key={index} className={cn("animate-pulse bg-beige", frameClass[shape])} />
        ))}
      </ul>
    </div>
  );
}

/**
 * Full-screen viewer. Arrow keys or a swipe move between photographs; Escape closes. On closing,
 * by Escape or by its button, the keyboard goes back to the photograph that opened it.
 */
function Lightbox({
  images,
  index,
  onIndexChange,
  onClose,
  returnFocusTo,
}: {
  images: GalleryImage[];
  index: number | null;
  onIndexChange: (index: number) => void;
  onClose: () => void;
  /** The photograph button that opened the viewer. */
  returnFocusTo: React.RefObject<HTMLElement | null>;
}) {
  const open = index !== null && index < images.length;
  const current = open ? images[index] : null;
  const count = images.length;
  const touchStart = React.useRef<number | null>(null);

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
          onCloseAutoFocus={(event) => {
            // The viewer is opened from a plain button, not a dialog trigger, so where the
            // keyboard returns to has to be said here; otherwise it is left on the page body.
            const opener = returnFocusTo.current;
            if (opener?.isConnected) {
              event.preventDefault();
              opener.focus();
            }
          }}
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
            <DialogPrimitive.Title className="tnum text-sm text-ivory/75">
              {index !== null ? `Photograph ${index + 1} of ${count}` : "Photograph"}
            </DialogPrimitive.Title>
            <DialogPrimitive.Close
              className="grid size-11 place-items-center rounded-sm text-ivory/80 transition-colors hover:bg-ivory/10 hover:text-ivory"
              aria-label="Close the viewer"
            >
              <X className="size-5" aria-hidden />
            </DialogPrimitive.Close>
          </div>

          <div
            className="relative flex min-h-0 flex-1 touch-pan-y items-center justify-center px-4 sm:px-16"
            onTouchStart={(event) => {
              touchStart.current = event.touches.length === 1 ? event.touches[0].clientX : null;
            }}
            onTouchEnd={(event) => {
              const from = touchStart.current;
              touchStart.current = null;
              if (from === null) return;
              const moved = event.changedTouches[0].clientX - from;
              if (Math.abs(moved) > 48) step(moved < 0 ? 1 : -1);
            }}
          >
            {current ? (
              <img
                key={current.id}
                {...responsiveImage(current.image_url, "100vw")}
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
                {current.caption?.trim() ? <p className="font-serif text-xl font-light text-ivory">{current.caption.trim()}</p> : null}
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
  const { content } = useSiteContent();
  usePageMeta(pageHeads.gallery(content));
  const gallery = useGallery({ publishedOnly: true });
  const [filter, setFilter] = React.useState<Filter>("all");
  const [viewing, setViewing] = React.useState<number | null>(null);
  const opener = React.useRef<HTMLElement | null>(null);

  const images = gallery.data ?? [];
  const available = galleryCategories.filter((category) => images.some((image) => image.category === category));
  const activeFilter: Filter = filter !== "all" && !available.includes(filter) ? "all" : filter;
  const shown = activeFilter === "all" ? images : images.filter((image) => image.category === activeFilter);
  const frames = framesFor(shown);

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
      <PageHero
        heading={content.gallery_intro.heading}
        body={content.gallery_intro.body}
        // The banner moves through photographs that are not in the grid below: every gallery
        // photograph is shown there, so using them here as well would show each of them twice.
        image={galleryLead(content)}
        slides={galleryBannerSlides.filter((src) => !images.some((image) => image.image_url === src))}
      />
      <ContentNotice />

      <section className="container-site py-16 lg:py-28" aria-label="Photographs">
        {gallery.isPending ? (
          <GallerySkeleton />
        ) : gallery.isError ? (
          <SectionError error={gallery.error} onRetry={() => void gallery.refetch()} title="The gallery could not be loaded" />
        ) : images.length === 0 ? (
          <QuietNote title="Our gallery is being prepared">
            Photographs of the waterfront, the restaurant and the celebrations held here will be shown on this page.
          </QuietNote>
        ) : (
          <>
            {available.length > 1 ? (
              <div role="group" aria-label="Filter photographs" className="flex flex-wrap gap-x-8 gap-y-1 border-b border-line-strong">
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
                        "-mb-px flex min-h-12 items-baseline border-b-2 pt-3 font-serif text-xl font-light transition-colors duration-300",
                        pressed ? "border-gold text-espresso" : "border-transparent text-muted hover:text-espresso",
                      )}
                    >
                      {option.label}
                      <span className="tnum ml-2 font-sans text-[13px] font-normal text-muted">{option.count}</span>
                    </button>
                  );
                })}
              </div>
            ) : null}

            <ul className={cn(gridClass, available.length > 1 && "mt-10 lg:mt-12")}>
              {shown.map((image, index) => (
                <li key={image.id} className={frameClass[frames[index]]}>
                  <button
                    type="button"
                    onClick={(event) => {
                      opener.current = event.currentTarget;
                      setViewing(index);
                    }}
                    className="group relative block size-full overflow-hidden bg-beige text-left"
                    aria-label={`View larger: ${describe(image)}`}
                  >
                    <img
                      {...responsiveImage(image.image_url, frameSizes[frames[index]])}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      className="size-full object-cover transition-transform duration-[1200ms] ease-out-quart group-hover:scale-[1.05] group-focus-visible:scale-[1.05]"
                    />
                    <span
                      aria-hidden
                      className="pointer-events-none absolute inset-x-0 bottom-0 flex translate-y-2 flex-col bg-gradient-to-t from-espresso-deep/85 via-espresso-deep/40 to-transparent px-4 pb-3.5 pt-12 text-ivory opacity-0 transition-[opacity,transform] duration-300 group-hover:translate-y-0 group-hover:opacity-100 group-focus-visible:translate-y-0 group-focus-visible:opacity-100"
                    >
                      {image.caption?.trim() ? (
                        <span className="font-serif text-xl font-light leading-snug">{image.caption.trim()}</span>
                      ) : null}
                      <span className="text-[13px] text-ivory/80">{galleryCategoryLabels[image.category] ?? ""}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <Lightbox images={shown} index={viewing} onIndexChange={setViewing} onClose={() => setViewing(null)} returnFocusTo={opener} />

      <ReserveBand />
    </>
  );
}
