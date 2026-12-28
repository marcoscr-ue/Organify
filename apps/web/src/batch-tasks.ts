import { msg } from "./i18n";
import type { Id, Item, ItemChanges } from "@organify/core";
import { scheduleChanges } from "./calendar-schedule";

export type BatchDateUnit = "minutes" | "hours" | "days" | "weeks" | "months";

export type BatchDateChange =
  | {
      mode: "shift";
      direction: "add" | "subtract";
      amount: number;
      unit: BatchDateUnit;
    }
  | {
      mode: "fixed";
      date: string;
      time?: string;
      allDay: boolean;
    }
  | { mode: "clear" };

export const batchDateUnitLabels: Record<BatchDateUnit, string> = {
  minutes: msg("Minutes"),
  hours: msg("Hours"),
  days: msg("Days"),
  weeks: msg("Weeks"),
  months: msg("Months"),
};

export function compileTaskRegex(
  pattern: string,
  caseSensitive: boolean,
): { regex?: RegExp; error?: string } {
  if (!pattern) return {};
  try {
    return { regex: new RegExp(pattern, caseSensitive ? "" : "i") };
  } catch (cause) {
    return {
      error:
        cause instanceof Error
          ? msg("Invalid regular expression: {0}", cause.message)
          : msg("Invalid regular expression."),
    };
  }
}

export function matchTasksByRegex(
  items: Item[],
  pattern: string,
  caseSensitive: boolean,
): { ids: Id[]; error?: string } {
  const trimmed = pattern;
  if (!trimmed) return { ids: [] };
  const compiled = compileTaskRegex(trimmed, caseSensitive);
  if (compiled.error) return { ids: [], error: compiled.error };
  const regex = compiled.regex;
  if (!regex) return { ids: [] };
  return {
    ids: items.filter((item) => regex.test(item.title)).map((item) => item.id),
  };
}

export function shiftDateValue(
  value: Date,
  direction: "add" | "subtract",
  amount: number,
  unit: BatchDateUnit,
): Date {
  const delta = direction === "subtract" ? -amount : amount;
  const next = new Date(value.getTime());
  if (unit === "minutes") {
    next.setMinutes(next.getMinutes() + delta);
  } else if (unit === "hours") {
    next.setHours(next.getHours() + delta);
  } else if (unit === "days") {
    next.setDate(next.getDate() + delta);
  } else if (unit === "weeks") {
    next.setDate(next.getDate() + delta * 7);
  } else {
    const day = next.getDate();
    next.setDate(1);
    next.setMonth(next.getMonth() + delta);
    const lastDay = new Date(
      next.getFullYear(),
      next.getMonth() + 1,
      0,
    ).getDate();
    next.setDate(Math.min(day, lastDay));
  }
  return next;
}

export function buildBatchDateChanges(
  item: Pick<Item, "start" | "due" | "allDay" | "recurrence">,
  change: BatchDateChange,
): ItemChanges | undefined {
  if (change.mode === "clear") {
    if (!item.start && !item.due) return undefined;
    return scheduleChanges(item, undefined, false);
  }

  if (change.mode === "fixed") {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(change.date)) return undefined;
    const [year, month, day] = change.date.split("-").map(Number);
    let hours = 0;
    let minutes = 0;
    if (!change.allDay) {
      const time =
        change.time && /^\d{2}:\d{2}$/.test(change.time)
          ? change.time
          : "09:00";
      [hours, minutes] = time.split(":").map(Number);
    }
    const target = new Date(year, month - 1, day, hours, minutes, 0, 0);
    if (!Number.isFinite(target.getTime())) return undefined;
    return scheduleChanges(item, target, change.allDay, item.recurrence);
  }

  const anchor = item.start ?? item.due;
  if (!anchor) return undefined;
  const parsed = new Date(anchor);
  if (!Number.isFinite(parsed.getTime())) return undefined;
  const shifted = shiftDateValue(
    parsed,
    change.direction,
    change.amount,
    change.unit,
  );
  const allDay =
    change.unit === "minutes" || change.unit === "hours"
      ? false
      : Boolean(item.allDay);
  return scheduleChanges(item, shifted, allDay, item.recurrence);
}

export function buildBatchTagChanges(
  item: Pick<Item, "tagIds">,
  action: "add" | "remove",
  tagIds: Id[],
): Id[] | undefined {
  if (!tagIds.length) return undefined;
  const current = new Set(item.tagIds);
  let changed = false;
  for (const id of tagIds) {
    if (action === "add") {
      if (!current.has(id)) {
        current.add(id);
        changed = true;
      }
    } else if (current.delete(id)) {
      changed = true;
    }
  }
  return changed ? [...current] : undefined;
}
