import { msg } from "./i18n";
import {
  matchesInbox,
  taskDuration,
  type Inbox,
  type Item,
  type ItemChanges,
} from "@organify/core";
import { rrulestr } from "rrule";

export const calendarZone =
  Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

export const repeatOptions = [
  { value: "", label: msg("Does not repeat") },
  { value: "FREQ=DAILY", label: msg("Daily") },
  { value: "FREQ=WEEKLY", label: msg("Weekly") },
  { value: "FREQ=MONTHLY", label: msg("Monthly") },
];

export function localStamp(date: Date): string {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 19);
}

// Interpret the recurrence in local wall time, as in the calendar.
export function taskRecurrence(anchor: Date, recurrence: string) {
  const dtstart = localStamp(anchor).replace(/[-:]/g, "");
  return rrulestr(`DTSTART:${dtstart}\nRRULE:${recurrence}`);
}

// Use the occurrence for display and sorting only. Edits still target the series.
export function tasksForDay(items: Item[], day: Date) {
  const localDay = localStamp(day).slice(0, 10);
  const midnight = new Date(localDay + "T00:00:00Z");
  return items.flatMap((item) => {
    const date = item.start ?? item.due;
    if (!date) return [];
    if (!item.recurrence) return matchesInbox(item, "today", day) ? [item] : [];
    try {
      const occurrence = taskRecurrence(new Date(date), item.recurrence).after(
        midnight,
        true,
      );
      const local = occurrence?.toISOString().slice(0, 19);
      if (!local?.startsWith(localDay)) return [];
      return [
        {
          ...item,
          [item.start ? "start" : "due"]: new Date(local).toISOString(),
        },
      ];
    } catch {
      return matchesInbox(item, "today", day) ? [item] : [];
    }
  });
}

export function matchesTaskInbox(item: Item, inbox: Inbox, now: Date) {
  const start =
    inbox === "in-progress" && taskDuration(item, "estimatedMinutes")
      ? latestTaskStart(item, now)
      : item.start;
  return matchesInbox(item, inbox, now, start);
}

export function latestTaskStart(item: Item, now: Date): string | undefined {
  if (!item.start || !item.recurrence || item.allDay || item.status === "done")
    return item.start;
  const anchor = new Date(item.start);
  if (!Number.isFinite(anchor.getTime()) || anchor > now) return item.start;
  try {
    const occurrence = taskRecurrence(anchor, item.recurrence).before(
      new Date(localStamp(now) + "Z"),
      true,
    );
    if (
      !occurrence ||
      occurrence.toISOString().slice(0, 19) === localStamp(anchor)
    )
      return item.start;
    return new Date(occurrence.toISOString().slice(0, 19)).toISOString();
  } catch {
    return item.start;
  }
}

export function scheduleChanges(
  item: Pick<Item, "start" | "due">,
  start: Date | undefined,
  allDay: boolean,
  recurrence?: string,
): ItemChanges {
  if (!start) {
    return {
      start: undefined,
      due: undefined,
      recurrence: undefined,
      allDay: undefined,
    };
  }

  return {
    [!item.start && item.due ? "due" : "start"]: start.toISOString(),
    allDay,
    recurrence: recurrence || undefined,
  };
}

export function shiftSeries(anchor: Date, from: Date, to: Date): Date {
  const stamp = (date: Date) => Date.parse(localStamp(date) + "Z");
  const shifted = new Date(stamp(anchor) + stamp(to) - stamp(from));
  return new Date(shifted.toISOString().slice(0, 19));
}
