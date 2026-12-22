import { Check, CheckCheck } from "lucide-react";
import { Link, useSearchParams } from "react-router";
import { toast } from "sonner";
import { PageHeader } from "@/components/admin/PageHeader";
import { Button } from "@/components/ui/button";
import { Badge, Card, EmptyState, ErrorState, TableSkeleton } from "@/components/ui/display";
import { Tabs, TabsList, TabsTrigger, Tooltip } from "@/components/ui/menus";
import { useMarkNotificationsRead, useNotifications, useUnreadNotificationCount } from "@/features/notifications/api";
import { formatDateTime, timeAgo } from "@/lib/dates";
import { getErrorMessage } from "@/lib/errors";
import { cn } from "@/lib/utils";
import type { Notification } from "@/types/domain";

const typeLabels: Record<Notification["type"], string> = {
  booking_request: "Reservation request",
  payment: "Payment",
  system: "System",
};

/** Only links inside the dashboard are followed; anything else is shown as plain text. */
function internalLink(link: string | null): string | null {
  return link && link.startsWith("/") && !link.startsWith("//") ? link : null;
}

export default function NotificationsPage() {
  const [params, setParams] = useSearchParams();
  const showAll = params.get("show") === "all";
  const list = useNotifications({ unreadOnly: !showAll, limit: 200 });
  const unread = useUnreadNotificationCount();
  const mark = useMarkNotificationsRead();
  const unreadCount = unread.data ?? 0;

  function markRead(id?: string) {
    mark.mutate(id, {
      onSuccess: () => {
        if (!id) toast.success("All notifications marked as read.");
      },
      onError: (e) => toast.error(getErrorMessage(e)),
    });
  }

  const items = list.data ?? [];

  return (
    <>
      <PageHeader
        title="Notifications"
        description="New reservation requests, payments and other events that need someone's attention."
        actions={
          <Button variant="outline" onClick={() => markRead()} disabled={unreadCount === 0 || mark.isPending}>
            <CheckCheck aria-hidden />
            Mark all as read
          </Button>
        }
      />

      <Tabs
        value={showAll ? "all" : "unread"}
        onValueChange={(value) =>
          setParams(
            (previous) => {
              const next = new URLSearchParams(previous);
              if (value === "all") next.set("show", "all");
              else next.delete("show");
              return next;
            },
            { replace: true },
          )
        }
        className="mb-4"
      >
        <TabsList aria-label="Which notifications to show">
          <TabsTrigger value="unread">
            Unread{unreadCount > 0 ? <span className="tnum ml-1.5 text-muted">({unreadCount.toLocaleString("en-PH")})</span> : null}
          </TabsTrigger>
          <TabsTrigger value="all">All</TabsTrigger>
        </TabsList>
      </Tabs>

      <Card>
        {list.isPending ? (
          <TableSkeleton rows={5} columns={3} />
        ) : list.isError ? (
          <ErrorState title="Notifications could not be loaded" error={list.error} onRetry={() => void list.refetch()} />
        ) : items.length === 0 ? (
          showAll ? (
            <EmptyState
              title="No notifications yet"
              description="New reservation requests from the website and other events will be listed here."
            />
          ) : (
            <EmptyState
              title="Nothing unread"
              description="You have seen every notification."
              action={
                <Button variant="outline" asChild>
                  <Link to="?show=all" replace>
                    Show all notifications
                  </Link>
                </Button>
              }
            />
          )
        ) : (
          <ul className="divide-y divide-line">
            {items.map((item) => {
              const isUnread = item.read_at === null;
              const to = internalLink(item.link);
              return (
                <li key={item.id} className={cn("flex items-start gap-4 px-5 py-4", isUnread && "bg-gold-wash/40")}>
                  <span
                    className={cn("mt-2 size-2 shrink-0 rounded-full", isUnread ? "bg-gold-deep" : "bg-transparent")}
                    aria-hidden
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      {to ? (
                        <Link
                          to={to}
                          onClick={() => (isUnread ? markRead(item.id) : undefined)}
                          className={cn(
                            "text-sm underline-offset-2 hover:underline",
                            isUnread ? "font-semibold text-charcoal" : "font-medium text-charcoal",
                          )}
                        >
                          {item.title}
                        </Link>
                      ) : (
                        <p className={cn("text-sm text-charcoal", isUnread ? "font-semibold" : "font-medium")}>
                          {item.title}
                        </p>
                      )}
                      <span className="sr-only">{isUnread ? "(unread)" : "(read)"}</span>
                      {item.audience === "admin" ? <Badge tone="outline">Administrators</Badge> : null}
                    </div>
                    {item.body ? <p className="mt-0.5 text-sm leading-relaxed text-muted">{item.body}</p> : null}
                    <p className="mt-1 text-xs text-muted">
                      {typeLabels[item.type] ?? "Notification"} ·{" "}
                      <time dateTime={item.created_at} title={formatDateTime(item.created_at)}>
                        {timeAgo(item.created_at)}
                      </time>
                    </p>
                  </div>
                  {isUnread ? (
                    <Tooltip label="Mark as read">
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        onClick={() => markRead(item.id)}
                        disabled={mark.isPending}
                        aria-label={`Mark "${item.title}" as read`}
                      >
                        <Check aria-hidden />
                      </Button>
                    </Tooltip>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </Card>
      {items.length >= 200 ? (
        <p className="mt-3 text-[13px] text-muted">Showing the 200 most recent notifications.</p>
      ) : null}
    </>
  );
}
