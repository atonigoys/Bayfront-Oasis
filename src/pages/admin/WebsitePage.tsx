import { ExternalLink } from "lucide-react";
import * as React from "react";
import { Link, Navigate, NavLink, useParams } from "react-router";
import { PageHeader } from "@/components/admin/PageHeader";
import { Button } from "@/components/ui/button";
import { Card, ErrorState, LoadingBlock } from "@/components/ui/display";
import { UnsavedChangesGuard } from "@/features/cms/forms";
import { AboutSection } from "@/features/cms/sections/AboutSection";
import { AnnouncementsSection } from "@/features/cms/sections/AnnouncementsSection";
import { ChecklistSection } from "@/features/cms/sections/ChecklistSection";
import { ContactSection } from "@/features/cms/sections/ContactSection";
import { GallerySection } from "@/features/cms/sections/GallerySection";
import { HomepageSection } from "@/features/cms/sections/HomepageSection";
import { IntroductionsSection } from "@/features/cms/sections/IntroductionsSection";
import { TestimonialsSection } from "@/features/cms/sections/TestimonialsSection";
import { useBusinessSettings, useSiteContent } from "@/features/content/api";
import { cn } from "@/lib/utils";

interface SectionEntry {
  /** URL segment after /admin/website; empty for the default section. */
  slug: string;
  label: string;
  component: React.ComponentType;
}

const sections: SectionEntry[] = [
  { slug: "", label: "Launch checklist", component: ChecklistSection },
  { slug: "homepage", label: "Homepage", component: HomepageSection },
  { slug: "about", label: "About", component: AboutSection },
  { slug: "sections", label: "Section introductions", component: IntroductionsSection },
  { slug: "gallery", label: "Gallery", component: GallerySection },
  { slug: "testimonials", label: "Testimonials", component: TestimonialsSection },
  { slug: "announcements", label: "Announcements", component: AnnouncementsSection },
  { slug: "contact", label: "Contact information", component: ContactSection },
];

const elsewhere = [
  { to: "/admin/packages", label: "Event packages" },
  { to: "/admin/menu", label: "Menu" },
];

const navItemClass = "block shrink-0 whitespace-nowrap rounded-sm px-3 py-2 text-sm transition-colors";

function SectionNav() {
  return (
    <nav aria-label="Website sections" className="min-w-0 lg:sticky lg:top-20">
      <ul className="scrollbar-quiet relative -mx-1 flex gap-1 overflow-x-auto px-1 pb-2 lg:mx-0 lg:flex-col lg:gap-0.5 lg:overflow-visible lg:px-0 lg:pb-0">
        {sections.map((section) => (
          <li key={section.slug} className="shrink-0">
            <NavLink
              to={section.slug ? `/admin/website/${section.slug}` : "/admin/website"}
              end
              className={({ isActive }) =>
                cn(
                  navItemClass,
                  isActive ? "bg-espresso font-medium text-ivory" : "text-charcoal hover:bg-sand",
                )
              }
            >
              {section.label}
            </NavLink>
          </li>
        ))}
        <li className="hidden px-3 pb-1 pt-5 text-xs text-muted lg:block" aria-hidden>
          Managed on their own pages
        </li>
        {elsewhere.map((item) => (
          <li key={item.to} className="shrink-0">
            <Link to={item.to} className={cn(navItemClass, "text-muted hover:bg-sand hover:text-charcoal")}>
              {item.label}
              <span className="sr-only"> (managed on its own page)</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** The website content manager: what visitors read and see, edited section by section. */
export default function WebsitePage() {
  const { section: slug = "" } = useParams();
  const content = useSiteContent();
  const settings = useBusinessSettings();

  const current = sections.find((section) => section.slug === slug);
  if (!current) return <Navigate to="/admin/website" replace />;
  const Section = current.component;

  return (
    <UnsavedChangesGuard>
      <PageHeader
        title="Website"
        description="Everything visitors read and see on the public site. Saved changes are live straight away."
        actions={
          <Button asChild variant="outline">
            <a href="/" target="_blank" rel="noopener">
              <ExternalLink aria-hidden />
              Open the website
            </a>
          </Button>
        }
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[13.5rem_minmax(0,1fr)] lg:gap-10">
        <SectionNav />
        <div className="min-w-0">
          {content.isPending || settings.isPending ? (
            <LoadingBlock label="Loading website content" className="min-h-72" />
          ) : content.isError || settings.isError ? (
            // Never fall back to the built-in defaults here: saving them would overwrite real content.
            <Card>
              <ErrorState
                title="The website content could not be loaded"
                error={content.error ?? settings.error}
                onRetry={() => {
                  void content.refetch();
                  void settings.refetch();
                }}
              />
            </Card>
          ) : (
            <Section key={current.slug} />
          )}
        </div>
      </div>
    </UnsavedChangesGuard>
  );
}
