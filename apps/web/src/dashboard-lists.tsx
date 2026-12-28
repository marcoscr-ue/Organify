import { msg, locale } from "./i18n";
import {
  eventOccurrences,
  type CalendarEvent,
  type EventOccurrence,
  type Item,
} from "@organify/core";
import { calendarZone, matchesTaskInbox } from "./calendar-schedule";
import { InterfaceIcon } from "./interface-icon";
import type { Overview } from "./workspace-overview";

const dateFormat = new Intl.DateTimeFormat(locale, {
  day: "numeric",
  month: "short",
});
const timeFormat = new Intl.DateTimeFormat(locale, {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: calendarZone,
});

export function TaskWidget({
  title,
  items,
  now,
  inbox,
  onOpen,
  onOpenTask,
  overview,
}: {
  overview?: Overview;
  onOpenTask: (id: string) => void;
  title: string;
  items: Item[];
  now: Date;
  inbox: "today" | "in-progress";
  onOpen: () => void;
}) {
  const matching = items.filter((item) =>
    inbox === "today"
      ? item.status !== "done"
      : matchesTaskInbox(item, inbox, now),
  );
  const total = inbox === "today" ? items.length : matching.length;

  return (
    <article className="dashboard-widget">
      <div className="dashboard-widget-heading">
        <div className="dashboard-widget-icon">
          <InterfaceIcon name={inbox === "today" ? "sun" : "clock"} />
        </div>
        <div className="min-w-0">
          <h3>{title}</h3>
          <p>
            {total} {total === 1 ? msg("task") : msg("tasks")}
            {total > matching.length &&
              ` · ${matching.length} ${matching.length === 1 ? msg("pending") : msg("pending tasks")}`}
          </p>
        </div>
      </div>
      {matching.length ? (
        <ul className="dashboard-task-list">
          {matching.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => onOpenTask(item.id)}
                title={item.title}
              >
                <span
                  className={`dashboard-status-dot status-${item.status}`}
                />
                <span className="grid min-w-0 flex-1 gap-0.5">
                  <span className="truncate">{item.title}</span>
                  {overview && (
                    <span className="truncate text-[0.68rem] text-muted">
                      {overview.tasks.get(item.id)?.space.name}
                    </span>
                  )}
                </span>
                <InterfaceIcon
                  name="chevron"
                  className="size-3.5 shrink-0 -rotate-90 text-muted"
                />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="dashboard-widget-empty">
          {inbox === "today"
            ? total
              ? msg("All tasks for today are complete.")
              : msg("No tasks for today.")
            : msg("No tasks in progress right now.")}
        </p>
      )}
      <button type="button" className="dashboard-widget-link" onClick={onOpen}>
        {msg("View tasks")}{" "}
        <InterfaceIcon name="chevron" className="size-3.5 -rotate-90" />
      </button>
    </article>
  );
}

export function AgendaWidget({
  events,
  now,
  overview,
  onOpenEvent,
  onOpen,
}: {
  overview?: Overview;
  onOpenEvent: (occurrence: EventOccurrence) => void;
  events: CalendarEvent[];
  now: Date;
  onOpen: () => void;
}) {
  const rangeStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const rangeEnd = new Date(rangeStart);
  rangeEnd.setDate(rangeEnd.getDate() + 14);
  const instant = (start: string) =>
    Date.parse(start.length === 10 ? start + "T00:00" : start);
  const upcoming = eventOccurrences(
    events,
    rangeStart,
    rangeEnd,
    calendarZone,
  ).sort((a, b) => instant(a.start) - instant(b.start));

  return (
    <article className="dashboard-widget">
      <div className="dashboard-widget-heading">
        <div className="dashboard-widget-icon">
          <InterfaceIcon name="calendar" />
        </div>
        <div className="min-w-0">
          <h3>{msg("Agenda")}</h3>
          <p>
            {msg("Next 14 days ·")} {upcoming.length}{" "}
            {upcoming.length === 1 ? msg("event") : msg("events")}
          </p>
        </div>
      </div>
      {upcoming.length ? (
        <ul className="dashboard-agenda-list">
          {upcoming.map((occurrence) => (
            <li key={occurrence.id}>
              <button
                type="button"
                onClick={() => onOpenEvent(occurrence)}
                title={occurrence.event.title}
              >
                <span className="grid min-w-0 flex-1 gap-0.5">
                  <span className="truncate">{occurrence.event.title}</span>
                  <span className="flex items-center gap-1 text-[0.68rem] text-muted">
                    <time className="shrink-0" dateTime={occurrence.start}>
                      {occurrence.event.timing.allDay
                        ? dateFormat.format(
                            new Date(`${occurrence.start}T12:00:00`),
                          )
                        : `${dateFormat.format(new Date(occurrence.start))} · ${timeFormat.format(new Date(occurrence.start))}`}
                    </time>
                    {overview && (
                      <span className="truncate">
                        ·{" "}
                        {overview.events.get(occurrence.segment.id)?.space.name}
                      </span>
                    )}
                  </span>
                </span>
                <InterfaceIcon
                  name="chevron"
                  className="size-3.5 shrink-0 -rotate-90 text-muted"
                />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="dashboard-widget-empty">{msg("No upcoming events.")}</p>
      )}
      <button type="button" className="dashboard-widget-link" onClick={onOpen}>
        {msg("Open agenda")}{" "}
        <InterfaceIcon name="chevron" className="size-3.5 -rotate-90" />
      </button>
    </article>
  );
}
