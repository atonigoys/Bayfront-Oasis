import { db } from "@/lib/db";

interface Orderable {
  id: string;
  sort_order: number;
}

/** A copy of `rows` with the row at `index` moved one place up (-1) or down (+1). Null when it cannot move. */
export function moved<T>(rows: T[], index: number, direction: -1 | 1): T[] | null {
  const target = index + direction;
  if (index < 0 || index >= rows.length || target < 0 || target >= rows.length) return null;
  const next = rows.slice();
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

/**
 * Saves a display order: each row's sort_order becomes its position in `rows`.
 * Only rows whose position changed are written.
 */
export async function persistOrder(
  table: "product_categories" | "products" | "event_types" | "event_packages",
  rows: Orderable[],
): Promise<void> {
  const changes = rows.map((row, index) => ({ row, index })).filter(({ row, index }) => row.sort_order !== index);
  const results = await Promise.all(
    changes.map(({ row, index }) => db.from(table).update({ sort_order: index }).eq("id", row.id)),
  );
  const failed = results.find((result) => result.error);
  if (failed?.error) throw failed.error;
}

/** The sort_order for a row added to the end of `rows`. */
export function nextSortOrder(rows: Orderable[]): number {
  return rows.reduce((max, row) => Math.max(max, row.sort_order), -1) + 1;
}
