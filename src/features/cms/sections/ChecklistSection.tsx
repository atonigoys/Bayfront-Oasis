import { CircleCheck, CircleDashed } from "lucide-react";
import { Link } from "react-router";
import { Card, ErrorState, LoadingBlock } from "@/components/ui/display";
import {
  useBusinessSettings,
  useEventPackages,
  useEventTypes,
  useGallery,
  useMenu,
  useSiteContent,
} from "@/features/content/api";
import { isStockImage } from "@/lib/constants";
import { cn, plural } from "@/lib/utils";
import { SectionHeading } from "../forms";

interface ChecklistItem {
  id: string;
  done: boolean;
  /** What is outstanding, or what has been completed. */
  title: string;
  detail: string;
  to: string;
  action: string;
}

function joinList(parts: string[]): string {
  if (parts.length <= 1) return parts[0] ?? "";
  return `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

/**
 * What still stands between this site and a public launch, worked out from
 * what is actually stored: placeholders in use, sections with nothing to show,
 * and details visitors will look for.
 */
export function ChecklistSection() {
  const { content } = useSiteContent();
  const { settings } = useBusinessSettings();
  const eventTypes = useEventTypes();
  const packages = useEventPackages();
  const menu = useMenu();
  const gallery = useGallery();

  const queries = [eventTypes, packages, menu, gallery];
  const failed = queries.find((query) => query.isError);

  const heading = (
    <SectionHeading
      title="Launch checklist"
      description="What to finish before sharing the website with guests. Each line is checked against what is stored right now."
      viewHref="/"
      viewLabel="View the website"
    />
  );

  if (failed) {
    return (
      <div>
        {heading}
        <Card>
          <ErrorState error={failed.error} onRetry={() => queries.forEach((query) => void query.refetch())} />
        </Card>
      </div>
    );
  }
  if (queries.some((query) => query.isPending)) {
    return (
      <div>
        {heading}
        <LoadingBlock label="Checking the website" />
      </div>
    );
  }

  const types = eventTypes.data ?? [];
  const publishedTypes = types.filter((type) => type.is_published);
  const publishedTypeIds = new Set(publishedTypes.map((type) => type.id));
  const typesOnPlaceholders = publishedTypes.filter((type) => isStockImage(type.image_url));

  const livePackages = (packages.data ?? []).filter(
    (item) => item.is_active && !item.is_sample && publishedTypeIds.has(item.event_type_id),
  );
  const liveMenuItems = (menu.data ?? [])
    .filter((category) => category.is_active && !category.is_sample)
    .flatMap((category) => category.products)
    .filter((product) => product.is_published && !product.is_sample);
  const livePhotos = (gallery.data ?? []).filter((image) => image.is_published && !image.is_sample);

  const missingContact = [
    settings.address ? null : "address",
    settings.phone ? null : "contact number",
    settings.email ? null : "email",
  ].filter((value): value is string => value !== null);

  const otherPlaceholders = [
    isStockImage(content.home_intro.image_url) ? "homepage introduction" : null,
    isStockImage(content.about.image_url) ? "About page (main)" : null,
    isStockImage(content.about.secondary_image_url) ? "About page (second)" : null,
    isStockImage(content.dining_intro.image_url) ? "Dining page" : null,
  ].filter((value): value is string => value !== null);

  const items: ChecklistItem[] = [
    {
      id: "hero",
      done: !isStockImage(content.home_hero.image_url),
      title: isStockImage(content.home_hero.image_url)
        ? "The homepage photograph is still a stock placeholder"
        : "The homepage shows your own photograph",
      detail: "The first thing visitors see. Replace it with a photograph of the venue.",
      to: "/admin/website/homepage",
      action: "Upload a photograph",
    },
    {
      id: "page-photos",
      done: otherPlaceholders.length === 0,
      title:
        otherPlaceholders.length === 0
          ? "Page photographs are your own"
          : `${plural(otherPlaceholders.length, "page photograph")} still ${otherPlaceholders.length === 1 ? "uses" : "use"} a stock placeholder`,
      detail:
        otherPlaceholders.length === 0
          ? "The homepage introduction, About and Dining pages use uploaded photographs."
          : `Still a placeholder: ${joinList(otherPlaceholders)}.`,
      to: otherPlaceholders[0]?.startsWith("About")
        ? "/admin/website/about"
        : otherPlaceholders[0] === "Dining page"
          ? "/admin/website/sections"
          : "/admin/website/homepage",
      action: "Replace photographs",
    },
    {
      id: "event-photos",
      done: typesOnPlaceholders.length === 0,
      title:
        typesOnPlaceholders.length === 0
          ? "Every event type has its own photograph"
          : `${plural(typesOnPlaceholders.length, "event type")} still ${typesOnPlaceholders.length === 1 ? "uses" : "use"} a stock placeholder`,
      detail:
        typesOnPlaceholders.length === 0
          ? "The Events page shows your own photographs."
          : `Still a placeholder: ${joinList(typesOnPlaceholders.map((type) => type.name))}.`,
      to: "/admin/packages",
      action: "Open event packages",
    },
    {
      id: "gallery",
      done: livePhotos.length > 0,
      title:
        livePhotos.length > 0
          ? `${plural(livePhotos.length, "gallery photograph")} published`
          : "No gallery photographs are published",
      detail:
        livePhotos.length > 0
          ? "The Gallery page has photographs to show."
          : "The Gallery page is empty until you upload photographs of the venue.",
      to: "/admin/website/gallery",
      action: "Open the gallery",
    },
    {
      id: "menu",
      done: liveMenuItems.length > 0,
      title:
        liveMenuItems.length > 0
          ? `${plural(liveMenuItems.length, "menu item")} published`
          : "No menu items are published",
      detail:
        liveMenuItems.length > 0
          ? "The Dining page shows your menu."
          : "The Dining page has no menu to show until items are added and published.",
      to: "/admin/menu",
      action: "Open the menu",
    },
    {
      id: "packages",
      done: livePackages.length > 0,
      title:
        livePackages.length > 0
          ? `${plural(livePackages.length, "event package")} active`
          : "No event packages are active",
      detail:
        livePackages.length > 0
          ? "Guests can see packages on the Events pages."
          : "Event pages invite an inquiry but list no packages, inclusions or prices until you enter them.",
      to: "/admin/packages",
      action: "Open event packages",
    },
    {
      id: "contact",
      done: missingContact.length === 0,
      title:
        missingContact.length === 0
          ? "Contact details are filled in"
          : `Contact details are missing: ${joinList(missingContact)}`,
      detail:
        missingContact.length === 0
          ? "The address, contact number and email appear on the Contact page and in the footer."
          : "Guests cannot reach you from the website without them.",
      to: "/admin/website/contact",
      action: "Enter contact details",
    },
    {
      id: "hours",
      done: settings.opening_hours.length > 0,
      title: settings.opening_hours.length > 0 ? "Opening hours are listed" : "Opening hours are not listed",
      detail:
        settings.opening_hours.length > 0
          ? "Shown on the Contact page and in the footer."
          : "The website leaves the hours out until you enter them.",
      to: "/admin/website/contact",
      action: "Enter opening hours",
    },
    {
      id: "story",
      done: content.about.story.trim() !== "",
      title: content.about.story.trim() !== "" ? "The brand story is written" : "The brand story has not been written",
      detail:
        content.about.story.trim() !== ""
          ? "Shown on the About page."
          : "The story part of the About page stays hidden until you write it.",
      to: "/admin/website/about",
      action: "Write the story",
    },
    {
      id: "sample",
      done: !settings.sample_data_loaded,
      title: settings.sample_data_loaded ? "Sample data is still loaded" : "No sample data is loaded",
      detail: settings.sample_data_loaded
        ? "Visitors never see it, but dashboard figures include demonstration records. Remove it before real trading starts."
        : "Dashboard figures reflect real records only.",
      to: "/admin/settings#sample-data",
      action: "Manage sample data",
    },
  ];

  const outstanding = items.filter((item) => !item.done);
  const done = items.filter((item) => item.done);

  return (
    <div>
      {heading}

      <p className="mb-4 text-sm text-charcoal" role="status">
        {outstanding.length === 0 ? (
          <>All {items.length} checks are complete.</>
        ) : (
          <>
            <span className="tnum font-semibold">
              {done.length} of {items.length}
            </span>{" "}
            complete, {outstanding.length} to do.
          </>
        )}
      </p>

      <Card>
        <ul className="divide-y divide-line">
          {[...outstanding, ...done].map((item) => (
            <li key={item.id} className="flex flex-wrap items-start gap-x-4 gap-y-2 p-4 sm:p-5">
              {item.done ? (
                <CircleCheck className="mt-0.5 size-5 shrink-0 text-success" aria-hidden />
              ) : (
                <CircleDashed className="mt-0.5 size-5 shrink-0 text-warning" aria-hidden />
              )}
              <div className="min-w-0 flex-1 basis-56">
                <p className={cn("text-sm font-medium", item.done ? "text-muted" : "text-charcoal")}>
                  <span className="sr-only">{item.done ? "Done: " : "To do: "}</span>
                  {item.title}
                </p>
                <p className="mt-0.5 text-[13px] leading-snug text-muted">{item.detail}</p>
              </div>
              <Link
                to={item.to}
                className="shrink-0 text-[13px] font-medium text-gold-deep underline underline-offset-4 hover:text-espresso"
              >
                {item.done ? "Review" : item.action}
                <span className="sr-only">: {item.title}</span>
              </Link>
            </li>
          ))}
        </ul>
      </Card>

      <div className="mt-6 max-w-3xl space-y-2 text-[13px] leading-relaxed text-muted">
        <p>
          <span className="font-medium text-charcoal">About the bundled photographs.</span> The site ships with licensed
          stock photographs so that pages are not blank while you prepare your own. They are placeholders, not pictures
          of Bayfront Oasis, and should be replaced before the site is promoted. The Gallery page never uses them.
        </p>
        <p>
          Event packages and the menu are managed on their own pages:{" "}
          <Link to="/admin/packages" className="text-gold-deep underline underline-offset-2">
            Event packages
          </Link>{" "}
          and{" "}
          <Link to="/admin/menu" className="text-gold-deep underline underline-offset-2">
            Menu
          </Link>
          .
        </p>
      </div>
    </div>
  );
}
