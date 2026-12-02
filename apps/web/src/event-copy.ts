import {
  occurrenceTiming,
  type EventInput,
  type EventOccurrence,
} from "@organify/core";

export function copyEventOccurrence(
  occurrence: EventOccurrence,
  timeZone: string,
): EventInput {
  const { event, start, end } = occurrence;
  return {
    title: event.title + " (copia)",
    notes: event.notes,
    projectId: event.projectId,
    color: event.color,
    reminderMinutes: event.reminderMinutes,
    timing: event.timing.allDay
      ? { allDay: true, start, end }
      : occurrenceTiming(
          event.timing,
          new Date(start),
          new Date(end),
          false,
          timeZone,
        ),
    recurrence: null,
  };
}
