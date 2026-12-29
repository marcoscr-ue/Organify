import { msg, locale } from "./i18n";
import FullCalendar from "@fullcalendar/react";
import { useRef } from "react";
import type { EventInput } from "@fullcalendar/core";
import type { Overview } from "./workspace-overview";
import { taskEvents } from "./task-calendar";
import de from "@fullcalendar/core/locales/de";
import enGB from "@fullcalendar/core/locales/en-gb";
import zhCN from "@fullcalendar/core/locales/zh-cn";
import es from "@fullcalendar/core/locales/es";
import fr from "@fullcalendar/core/locales/fr";
import ptBR from "@fullcalendar/core/locales/pt-br";
import dayGridPlugin from "@fullcalendar/daygrid";
import timeGridPlugin from "@fullcalendar/timegrid";
import listPlugin from "@fullcalendar/list";
import interactionPlugin from "@fullcalendar/interaction";
import {
  eventOccurrences,
  occurrenceTiming,
  type CalendarEvent,
  type EventOccurrence,
  type EventTiming,
  type Id,
  type Item,
  type ItemChanges,
  type Project,
  type TaskTag,
} from "@organify/core";
import {
  calendarZone,
  localStamp,
  scheduleChanges,
  shiftSeries,
} from "./calendar-schedule";
import type { EventShortcutAction } from "./events";
import {
  useWorkspaceShortcuts,
  shortcutTarget,
  type ShortcutBindings,
} from "./workspace-shortcuts";

const plugins = [dayGridPlugin, timeGridPlugin, listPlugin, interactionPlugin];
const views = {
  timeGridDay: msg("Day"),
  timeGridWeek: msg("Week"),
  dayGridMonth: msg("Month"),
  listWeek: msg("Agenda"),
};

export type CalendarPosition = { view: string; date: string };

export function CalendarView({
  overview,
  items,
  tags,
  events,
  projects,
  open,
  openEvent,
  reschedule,
  rescheduleOccurrence,
  position,
  onPositionChange,
  expanded = false,
  bindings,
}: {
  overview?: Overview;
  items: Item[];
  tags: TaskTag[];
  events: CalendarEvent[];
  projects: ReadonlyMap<Id, Project>;
  open: (id: Id) => void;
  openEvent: (
    occurrence: EventOccurrence,
    intent?: EventShortcutAction,
  ) => void;
  bindings?: ShortcutBindings;
  reschedule: (id: Id, changes: ItemChanges) => Promise<boolean>;
  rescheduleOccurrence: (
    occurrence: EventOccurrence,
    timing: EventTiming,
  ) => Promise<boolean>;
  position?: CalendarPosition;
  onPositionChange?: (position: CalendarPosition) => void;
  expanded?: boolean;
}) {
  const calendar = useRef<FullCalendar>(null);
  useWorkspaceShortcuts(bindings, (action) => {
    if (
      action === "sidebar" ||
      action === "create" ||
      action === "mark" ||
      action === "tag"
    )
      return;
    const target = shortcutTarget("event");
    const id = target?.dataset.eventShortcut;
    const occurrence = id
      ? (calendar.current?.getApi().getEventById(id)?.extendedProps
          .occurrence as EventOccurrence | undefined)
      : undefined;
    if (!occurrence) return;
    openEvent(occurrence, action);
    return true;
  });
  return (
    <section
      aria-label={msg("Task and event calendar")}
      className={`organify-calendar min-w-0 overflow-x-auto rounded-lg border border-line p-2 sm:p-3 ${expanded ? "h-full" : ""}`}
    >
      <FullCalendar
        ref={calendar}
        plugins={plugins}
        locales={[de, enGB, es, fr, ptBR, zhCN]}
        locale={locale.toLowerCase()}
        timeZone="local"
        initialView={
          position && Object.hasOwn(views, position.view)
            ? position.view
            : "dayGridMonth"
        }
        initialDate={position?.date}
        datesSet={({ view }) =>
          onPositionChange?.({
            view: view.type,
            date: localStamp(view.calendar.getDate()).slice(0, 10),
          })
        }
        headerToolbar={{
          left: "prev,next today",
          center: "title",
          right: "timeGridDay,timeGridWeek,dayGridMonth,listWeek",
        }}
        buttonText={views}
        height={expanded ? "100%" : "auto"}
        expandRows={expanded}
        dayMaxEvents
        eventDisplay="block"
        eventMinHeight={24}
        views={{ timeGridWeek: { displayEventEnd: false } }}
        eventStartEditable
        eventTimeFormat={{ hour: "2-digit", minute: "2-digit", hour12: false }}
        events={({ start, end }, complete, fail) => {
          try {
            const commitments = eventOccurrences(
              events,
              start,
              end,
              calendarZone,
            ).map((occurrence): EventInput => {
              const { event } = occurrence;
              const color =
                event.color ??
                (event.projectId
                  ? projects.get(event.projectId)?.color
                  : undefined) ??
                "var(--accent-ink)";
              return {
                id: occurrence.id,
                title: overview
                  ? overview.events.get(event.id)?.space.name +
                    " · " +
                    event.title
                  : event.title,
                allDay: event.timing.allDay,
                start: occurrence.start,
                end: occurrence.end,
                startEditable: Boolean(event.recurrence),
                durationEditable: false,
                interactive: true,
                classNames: ["calendar-commitment"],
                borderColor: color,
                backgroundColor: `color-mix(in srgb, ${color} 18%, var(--paper))`,
                textColor: "var(--foreground)",
                extendedProps: { occurrence },
              };
            });
            complete([
              ...taskEvents(
                items,
                projects,
                start,
                end,
                tags,
                overview
                  ? (id) => overview.tasks.get(id)?.space.name
                  : undefined,
              ),
              ...commitments,
            ]);
          } catch (error) {
            fail(
              error instanceof Error
                ? error
                : new Error(msg("Could not load recurrences.")),
            );
          }
        }}
        eventClick={({ event }) => {
          const taskId: unknown = event.extendedProps.taskId;
          if (typeof taskId === "string") open(taskId);
          const occurrence = event.extendedProps.occurrence as
            EventOccurrence | undefined;
          if (occurrence) openEvent(occurrence);
        }}
        eventDidMount={({ el, event, isMirror }) => {
          const taskId: unknown = event.extendedProps.taskId;
          if (!isMirror && typeof taskId === "string")
            el.dataset.taskShortcut = taskId;
          if (!isMirror && event.extendedProps.occurrence)
            el.dataset.eventShortcut = event.id;
        }}
        eventDrop={async ({ event, oldEvent, revert }) => {
          const occurrence = oldEvent.extendedProps.occurrence as
            EventOccurrence | undefined;
          if (occurrence) {
            if (!occurrence.event.recurrence || !event.start) {
              revert();
              return;
            }
            const end = event.end ?? new Date(event.start);
            if (!event.end) {
              if (event.allDay) end.setDate(end.getDate() + 1);
              else end.setTime(+end + 3_600_000);
            }
            const timing = occurrenceTiming(
              occurrence.event.timing,
              event.start,
              end,
              event.allDay,
              calendarZone,
            );
            if (!(await rescheduleOccurrence(occurrence, timing))) revert();
            return;
          }
          const item = items.find(
            ({ id }) => id === event.extendedProps.taskId,
          );
          const date = item?.start ?? item?.due;
          if (!item || !date || !event.start || !oldEvent.start) {
            revert();
            return;
          }
          const next = item.recurrence
            ? shiftSeries(new Date(date), oldEvent.start, event.start)
            : event.start;
          if (event.allDay) next.setHours(0, 0, 0, 0);
          if (
            !(await reschedule(
              item.id,
              scheduleChanges(item, next, event.allDay, item.recurrence),
            ))
          )
            revert();
        }}
      />
    </section>
  );
}
