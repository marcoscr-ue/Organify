import { locale } from "./i18n";
import type { Item } from "@organify/core";

export type TaskSort = "manual" | "date" | "name" | "status";
const names = new Intl.Collator(locale, { numeric: true, sensitivity: "base" });
const statuses = { todo: 0, doing: 1, done: 2 };

export function sortTasks(items: Item[], by: TaskSort, descending: boolean) {
  if (by === "manual") return items;
  return [...items].sort((a, b) => {
    let order: number;
    if (by === "date") {
      const first = a.start ?? a.due;
      const second = b.start ?? b.due;
      // Undated tasks stay at the end in both directions.
      if (!first || !second) return Number(!first) - Number(!second);
      order = Date.parse(first) - Date.parse(second);
    } else if (by === "status") order = statuses[a.status] - statuses[b.status];
    else order = names.compare(a.title, b.title);
    return (descending ? -1 : 1) * order;
  });
}
