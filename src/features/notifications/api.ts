import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { unwrap } from "@/lib/errors";
import { qk } from "@/lib/query";
import { db } from "@/lib/db";
import type { Notification } from "@/types/domain";

export async function fetchNotifications(options: { unreadOnly?: boolean; limit?: number } = {}): Promise<Notification[]> {
  let query = db
    .from("notifications")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(options.limit ?? 50);
  if (options.unreadOnly) query = query.is("read_at", null);
  return (unwrap(await query) as Notification[] | null) ?? [];
}

export async function countUnreadNotifications(): Promise<number> {
  const { count, error } = await db
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .is("read_at", null);
  if (error) throw error;
  return count ?? 0;
}

/** Unread count for the bell. Checked every minute while the page is in use, and when someone returns to it. */
export function useUnreadNotificationCount() {
  return useQuery({
    queryKey: [...qk.notifications, "unread-count"],
    queryFn: countUnreadNotifications,
    refetchInterval: 60_000,
    staleTime: 20_000,
  });
}

export function useNotifications(options: { unreadOnly?: boolean; limit?: number } = {}) {
  return useQuery({
    queryKey: [...qk.notifications, "list", options.unreadOnly ?? false, options.limit ?? 50],
    queryFn: () => fetchNotifications(options),
    refetchInterval: 60_000,
  });
}

/** Marks one notification as read, or every unread notification when no id is given. */
export function useMarkNotificationsRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id?: string) => {
      const { data } = await db.auth.getUser();
      let query = db
        .from("notifications")
        .update({ read_at: new Date().toISOString(), read_by: data.user?.id ?? null })
        .is("read_at", null);
      if (id) query = query.eq("id", id);
      const { error } = await query;
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: qk.notifications }),
  });
}
