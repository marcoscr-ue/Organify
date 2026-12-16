import type { EventInput } from "@fullcalendar/core";
import {
  taskDuration,
  type Id,
  type Item,
  type Project,
  type TaskTag,
} from "@organify/core";
import { localStamp, taskRecurrence } from "./calendar-schedule";

export function taskEvents(
  items: Item[],
  projects: ReadonlyMap<Id, Project>,
  start: Date,
  end: Date,
  tags: TaskTag[] = [],
  workspaceName?: (id: Id) => string | undefined,
): EventInput[] {
  return items.flatMap((item) => {
    const date = item.start ?? item.due;
    if (!date) return [];
    const anchor = new Date(date);
    const minutes =
      item.start && !item.allDay
        ? taskDuration(item, "estimatedMinutes")
        : undefined;
    const duration = (minutes ?? 0) * 60_000;
    const eventEnd = (start: Date) => {
      if (item.allDay) return;
      // A point needs a positive range so FullCalendar does not supply its
      // default one-hour duration. The end is exclusive, including midnight.
      const end = new Date(start.getTime() + (duration || 1));
      if (Number.isFinite(end.getTime())) return end;
    };
    const color = item.projectId
      ? projects.get(item.projectId)?.color
      : undefined;
    const space = workspaceName?.(item.id);
    const event: EventInput = {
      title: [
        space ? space + " · " + item.title : item.title,
        ...tags
          .filter((tag) => item.tagIds.includes(tag.id))
          .map((tag) => "#" + tag.name),
      ].join("  "),
      allDay: item.allDay ?? false,
      extendedProps: { taskId: item.id },
      ...(!item.allDay &&
        !duration && {
          displayEventEnd: false,
          classNames: [
            "calendar-point-task",
            ...(anchor.getHours() === 23 && anchor.getMinutes() >= 30
              ? ["calendar-point-task-late"]
              : []),
          ],
        }),
      ...(color && {
        borderColor: color,
        backgroundColor: `color-mix(in srgb, ${color} 20%, var(--paper))`,
        textColor: "var(--foreground)",
      }),
    };
    const prefix = localStamp(anchor);
    if (!item.recurrence) {
      return [
        {
          ...event,
          id: item.id,
          start: item.allDay ? prefix.slice(0, 10) : date,
          end: eventEnd(anchor),
        },
      ];
    }

    // rrule operates on UTC fields. Use local wall-clock values to keep a
    // recurring task at the same local time when daylight saving changes.
    const floating = (date: Date) => new Date(localStamp(date) + "Z");
    const rule = taskRecurrence(anchor, item.recurrence);
    // Include occurrences that start before the view and finish inside it.
    const earliest = new Date(
      Math.max(anchor.getTime(), start.getTime() - duration),
    );
    return rule
      .between(floating(earliest), floating(end), true)
      .map((occurrence) => {
        const local = occurrence.toISOString().slice(0, 19);
        return {
          ...event,
          id: `${item.id}/${local}`,
          start: item.allDay ? local.slice(0, 10) : local,
          end: eventEnd(new Date(local)),
        };
      });
  });
}
