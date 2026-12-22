import { X } from "lucide-react";
import * as React from "react";
import { Link } from "react-router";
import { useAnnouncements } from "@/features/content/api";
import type { Announcement } from "@/types/domain";

const STORAGE_KEY = "bayfront-oasis-dismissed-announcements";

function readDismissed(): string[] {
  try {
    const stored = JSON.parse(window.sessionStorage.getItem(STORAGE_KEY) ?? "[]");
    return Array.isArray(stored) ? stored.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

function AnnouncementLink({ announcement }: { announcement: Announcement }) {
  const url = announcement.link_url?.trim();
  if (!url) return null;
  const label = announcement.link_label?.trim() || "Read more";
  const className = "ml-2 whitespace-nowrap font-medium underline underline-offset-4 hover:no-underline";
  if (url.startsWith("/")) {
    return (
      <Link to={url} className={className}>
        {label}
      </Link>
    );
  }
  if (!/^https?:\/\//i.test(url)) return null;
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className={className}>
      {label}
    </a>
  );
}

/**
 * Current announcements from the dashboard, shown as a slim bar above the
 * navigation. A visitor can step through them and dismiss each for the visit.
 */
export function AnnouncementBar() {
  const { data } = useAnnouncements({ currentOnly: true });
  const [dismissed, setDismissed] = React.useState<string[]>(readDismissed);
  const [index, setIndex] = React.useState(0);

  const visible = (data ?? []).filter((a) => !dismissed.includes(a.id));
  if (visible.length === 0) return null;
  const current = visible[Math.min(index, visible.length - 1)];

  function dismiss() {
    const next = [...dismissed, current.id];
    setDismissed(next);
    setIndex(0);
    try {
      window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Private browsing may refuse storage; the bar still closes for this page view.
    }
  }

  return (
    <aside aria-label="Announcement" className="no-print border-b border-gold-soft bg-gold-wash text-espresso">
      <div className="container-site flex items-start gap-3 py-2.5 text-sm leading-snug">
        <p className="min-w-0 flex-1">
          <span className="font-semibold">{current.title}</span>
          {current.body ? <span className="ml-2 text-walnut-soft">{current.body}</span> : null}
          <AnnouncementLink announcement={current} />
        </p>
        {visible.length > 1 ? (
          <button
            type="button"
            className="shrink-0 whitespace-nowrap text-[13px] font-medium text-gold-deep underline-offset-4 hover:underline"
            onClick={() => setIndex((i) => (Math.min(i, visible.length - 1) + 1) % visible.length)}
          >
            Next ({Math.min(index, visible.length - 1) + 1} of {visible.length})
          </button>
        ) : null}
        <button
          type="button"
          className="-my-1 -mr-1.5 grid size-7 shrink-0 place-items-center rounded-sm text-walnut-soft hover:bg-gold-soft/60 hover:text-espresso"
          onClick={dismiss}
          aria-label="Dismiss this announcement"
        >
          <X className="size-4" aria-hidden />
        </button>
      </div>
    </aside>
  );
}
