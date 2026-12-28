import { msg, locale } from "./i18n";
import { Dialog } from "@/components/ui/dialog";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import {
  eventFrequencies,
  eventOccurrences,
  firstEventStart,
  isEventSchedule,
  occurrenceTiming,
  plannedEventTiming,
  shiftRoutineDate,
  type CalendarEvent,
  type EventInput,
  type EventOccurrence,
  type EventRecurrence,
  type EventTiming,
  type Project,
} from "@organify/core";
import type {
  EventFutureChanges,
  EventFutureImpact,
  EventSeriesChanges,
  TaskRepositories,
} from "@organify/storage";
import { Button } from "@/components/ui/button";
import { CloseDialogButton } from "./app-overlays";
import { calendarZone, localStamp } from "./calendar-schedule";
import { InterfaceIcon } from "./interface-icon";
import { DuplicateMenu } from "./duplicate-menu";
import { copyEventOccurrence } from "./event-copy";
import { ProjectSelect } from "./task-controls";
import {
  reminderPermission,
  reminderPermissionEvent,
  requestReminderPermission,
} from "./reminders";
import {
  useWorkspaceShortcuts,
  shortcutTarget,
  type ShortcutBindings,
} from "./workspace-shortcuts";

const frequencies = {
  daily: msg("Daily"),
  weekly: msg("Weekly"),
  monthly: msg("Monthly"),
};
const reminderOptions = [0, 5, 10, 15, 30, 60, 120, 1440, 10080];

function reminderLabel(minutes: number) {
  if (minutes === 0) return msg("At event time");
  if (minutes === 60) return msg("1 hour before");
  if (minutes === 120) return msg("2 hours before");
  if (minutes === 1440) return msg("24 hours before");
  if (minutes === 10080) return msg("7 days before");
  return msg("{0} minutes before", minutes);
}

function EventReminderPermission() {
  const [permission, setPermission] = useState<string>();
  const [message, setMessage] = useState("");
  const [requesting, setRequesting] = useState(false);
  useEffect(() => {
    let active = true;
    const refresh = () => {
      void reminderPermission().then(
        (value) => {
          if (active) setPermission(value);
        },
        () => {
          if (active) setPermission("unsupported");
        },
      );
    };
    refresh();
    window.addEventListener("focus", refresh);
    window.addEventListener(reminderPermissionEvent, refresh);
    return () => {
      active = false;
      window.removeEventListener("focus", refresh);
      window.removeEventListener(reminderPermissionEvent, refresh);
    };
  }, []);
  if (!permission || permission === "granted") return null;
  return (
    <div className="grid gap-1 text-sm">
      {permission === "unsupported" ? (
        <p className="text-muted">
          {msg("This device doesn't support local notifications.")}
        </p>
      ) : (
        <button
          type="button"
          className="topbar-button justify-self-start px-3"
          disabled={requesting}
          onClick={() => {
            setRequesting(true);
            setMessage("");
            void requestReminderPermission()
              .catch((error: unknown) =>
                setMessage(
                  error instanceof Error
                    ? error.message
                    : msg("Could not enable notification."),
                ),
              )
              .finally(() => setRequesting(false));
          }}
        >
          {msg("Allow notifications on this device")}
        </button>
      )}
      {message && (
        <p role="alert" className="text-danger">
          {message}
        </p>
      )}
    </div>
  );
}
const monthLabel = new Intl.DateTimeFormat(locale, {
  month: "long",
  year: "numeric",
});
const dayLabel = new Intl.DateTimeFormat(locale, {
  dateStyle: "medium",
  timeZone: "UTC",
});
const timeLabel = new Intl.DateTimeFormat(locale, {
  dateStyle: "medium",
  timeStyle: "short",
});

export type EventShortcutAction = "edit" | "rename" | "delete" | "duplicate";
export type EventDialogAction = (
  { date?: string } | EventOccurrence | { created: CalendarEvent }
) & {
  intent?: EventShortcutAction;
};

function occurrenceLabel({ event, start, end }: EventOccurrence) {
  if (event.timing.allDay) {
    const last = shiftRoutineDate(end, -1);
    const label =
      start === last
        ? dayLabel.format(new Date(start))
        : dayLabel.formatRange(new Date(start), new Date(last));
    return msg("{0} · All day", label);
  }
  return timeLabel.formatRange(new Date(start), new Date(end));
}

function plannedLabel(start: string) {
  const date = dayLabel.format(new Date(start.slice(0, 10)));
  return start.length > 10 ? msg("{0} at {1}", date, start.slice(11)) : date;
}

const eventScopes = {
  single: msg("Only this event"),
  future: msg("This and future events"),
  series: msg("All events"),
};
type EventScope = keyof typeof eventScopes;

function seriesTimingChange(previous: EventTiming, next: EventTiming) {
  const day = (stamp: string) => Date.parse(stamp.slice(0, 10));
  const duration = (timing: EventTiming) => {
    const suffix = timing.allDay ? "" : "Z";
    return Date.parse(timing.end + suffix) - Date.parse(timing.start + suffix);
  };
  const milliseconds = duration(next);
  const startTime = next.start.slice(11);
  return {
    dayShift: (day(next.start) - day(previous.start)) / 86_400_000,
    ...(next.allDay !== previous.allDay && { allDay: next.allDay }),
    ...(!next.allDay &&
      startTime !== previous.start.slice(11) && { startTime }),
    ...(next.allDay !== previous.allDay || milliseconds !== duration(previous)
      ? { duration: { allDay: next.allDay, milliseconds } }
      : {}),
    ...(!next.allDay && previous.allDay && { timeZone: next.timeZone }),
  };
}

export function EventsAgenda({
  day,
  workspaceName,
  events,
  create,
  open,
  bindings,
}: {
  day?: Date;
  workspaceName?: (id: string) => string | undefined;
  events: CalendarEvent[];
  create: (date: string) => void;
  open: (occurrence: EventOccurrence, intent?: EventShortcutAction) => void;
  bindings?: ShortcutBindings;
}) {
  const [month, setMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  function shift(amount: number) {
    setMonth(new Date(month.getFullYear(), month.getMonth() + amount, 1));
  }
  const start = day
    ? new Date(day.getFullYear(), day.getMonth(), day.getDate())
    : month;
  const end = day
    ? new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1)
    : new Date(month.getFullYear(), month.getMonth() + 1, 1);
  const today = day ?? new Date();
  const defaultDate = today >= start && today < end ? today : start;
  const createForMonth = () => create(localStamp(defaultDate).slice(0, 10));
  useWorkspaceShortcuts(bindings, (action) => {
    if (action === "sidebar" || action === "mark" || action === "tag") return;
    if (action === "create") {
      if (day) return; // Hoy reserves the create shortcut for tasks.
      createForMonth();
      return true;
    }
    const target = shortcutTarget("event");
    const occurrence = occurrences.find(
      ({ id }) => id === target?.dataset.eventShortcut,
    );
    if (!occurrence) return;
    open(occurrence, action);
    return true;
  });
  const occurrences = eventOccurrences(events, start, end, calendarZone).sort(
    (a, b) => {
      const instant = (value: string) =>
        Date.parse(value.length === 10 ? value + "T00:00" : value);
      return (
        instant(a.start) - instant(b.start) ||
        a.event.title.localeCompare(b.event.title, locale)
      );
    },
  );
  return (
    <section
      className={day ? "task-panel mb-5" : "task-panel"}
      aria-label={day ? msg("Today's events") : msg("Event agenda")}
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        {day ? (
          <h2 className="flex items-center gap-2 font-semibold">
            <InterfaceIcon name="calendar" /> {msg("Today's events")}{" "}
            <span className="task-count">{occurrences.length}</span>
          </h2>
        ) : (
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="topbar-button size-9"
              onClick={() => shift(-1)}
              aria-label={msg("Previous month")}
            >
              ‹
            </button>
            <h2
              className="min-w-28 text-center font-semibold first-letter:uppercase"
              aria-live="polite"
            >
              {monthLabel.format(month)}
            </h2>
            <button
              type="button"
              className="topbar-button size-9"
              onClick={() => shift(1)}
              aria-label={msg("Next month")}
            >
              ›
            </button>
          </div>
        )}
        <Button onClick={createForMonth}>
          {workspaceName ? msg("New event in Personal") : msg("New event")}
        </Button>
      </div>
      {occurrences.length ? (
        <ul className="grid gap-2">
          {occurrences.map((occurrence) => (
            <li
              key={occurrence.id}
              className="flex items-center gap-1"
              data-event-shortcut={occurrence.id}
            >
              <button
                type="button"
                className="flex min-w-0 flex-1 items-center gap-3 rounded-md border border-line px-3 py-2.5 text-left hover:bg-tint focus-visible:outline-2 focus-visible:outline-primary"
                onClick={() => open(occurrence)}
              >
                <span
                  className="grid size-8 shrink-0 place-items-center rounded-md bg-tint text-accent-ink"
                  style={
                    occurrence.event.color
                      ? { boxShadow: `inset 3px 0 ${occurrence.event.color}` }
                      : undefined
                  }
                >
                  <InterfaceIcon name="calendar" />
                </span>
                <span className="grid min-w-0 gap-0.5">
                  <span className="wrap-anywhere font-medium">
                    {workspaceName && (
                      <span className="mr-2 text-xs text-accent-ink">
                        {workspaceName(occurrence.event.id)}
                      </span>
                    )}
                    {occurrence.event.title}
                  </span>
                  <span className="text-sm text-muted">
                    {occurrenceLabel(occurrence)}
                    {occurrence.event.recurrence
                      ? ` · ${frequencies[occurrence.event.recurrence.frequency]}`
                      : ""}
                  </span>
                </span>
              </button>
              <DuplicateMenu
                name={occurrence.event.title}
                label={msg("Duplicate event")}
                duplicate={() => open(occurrence, "duplicate")}
              />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">
          {day ? msg("No events today.") : msg("No events this month.")}
        </p>
      )}
    </section>
  );
}

export function EventDialog({
  action,
  store,
  projects,
  projectId,
  reminders,
  onCreate,
  close,
}: {
  action: EventDialogAction;
  store: TaskRepositories["events"];
  projects: Project[];
  projectId?: string;
  reminders: boolean;
  onCreate?: (id: string) => void;
  close: () => void;
}) {
  const occurrence = "event" in action ? action : undefined;
  const [created] = useState(() =>
    "created" in action ? action.created : undefined,
  );
  const date = "date" in action ? action.date : undefined;
  const original = occurrence?.event ?? created;
  const projectName = projects.find(
    ({ id }) => id === original?.projectId,
  )?.name;
  const recurring = Boolean(original?.recurrence);
  const [scope, setScope] = useState<EventScope>(
    created?.recurrence ? "series" : "single",
  );
  const [mode, setMode] = useState<
    | "detail"
    | "editor"
    | "choose-edit"
    | "choose-delete"
    | "delete"
    | "confirm-scope"
  >(
    !occurrence || action.intent === "duplicate"
      ? "editor"
      : action.intent === "delete"
        ? recurring
          ? "choose-delete"
          : "delete"
        : action.intent === "edit" || action.intent === "rename"
          ? recurring
            ? "choose-edit"
            : "editor"
          : "detail",
  );
  const [confirmation, setConfirmation] = useState<{
    editing: boolean;
    impact: EventFutureImpact;
    commit: (revision: string) => Promise<void>;
  }>();
  const [draft, setDraft] = useState<EventInput>();
  const [copy] = useState(() =>
    action.intent === "duplicate" && occurrence
      ? copyEventOccurrence(occurrence, calendarZone)
      : undefined,
  );
  const editorEvent =
    occurrence && scope !== "single"
      ? {
          ...occurrence.segment,
          timing: plannedEventTiming(
            occurrence.segment.timing,
            scope === "series"
              ? firstEventStart(occurrence.segment)
              : occurrence.originalStart,
          ),
        }
      : occurrence && recurring
        ? {
            ...occurrence.event,
            timing: occurrence.event.timing.allDay
              ? {
                  allDay: true as const,
                  start: occurrence.start,
                  end: occurrence.end,
                }
              : occurrenceTiming(
                  occurrence.event.timing,
                  new Date(occurrence.start),
                  new Date(occurrence.end),
                  false,
                  calendarZone,
                ),
          }
        : original;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  useLayoutEffect(() => {
    if (mode === "editor")
      dialog.current
        ?.querySelector<HTMLInputElement>("input[name=title]")
        ?.focus();
    else heading.current?.focus();
  }, [mode]);

  async function act(operation: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    try {
      await operation();
    } catch (error) {
      setError(
        error instanceof Error ? error.message : msg("Could not save event."),
      );
    } finally {
      setBusy(false);
    }
  }

  function write(operation: () => Promise<unknown>) {
    return act(async () => {
      await operation();
      close();
    });
  }

  function previewScope(
    editing: boolean,
    preview: () => Promise<EventFutureImpact>,
    commit: (revision: string) => Promise<void>,
  ) {
    return act(async () => {
      const impact = await preview();
      if (impact.replacesSchedule) {
        setConfirmation({ editing, impact, commit });
        setMode("confirm-scope");
      } else {
        await commit(impact.revision);
        close();
      }
    });
  }

  function previewFuture(changes: EventFutureChanges | null) {
    if (!occurrence) return Promise.resolve();
    const { id } = occurrence.segment;
    const { originalStart } = occurrence;
    return previewScope(
      changes !== null,
      () => store.previewFuture(id, originalStart, changes),
      (revision) => store.changeFuture(id, originalStart, changes, revision),
    );
  }

  function previewSeries(changes: EventSeriesChanges | null) {
    const id = occurrence?.segment.id ?? created?.id;
    if (!id) return Promise.resolve();
    return previewScope(
      changes !== null,
      () => store.previewSeries(id, changes),
      (revision) => store.changeSeries(id, changes, revision),
    );
  }

  function save(input: EventInput) {
    if (copy) return write(() => store.create(input));
    if (!editorEvent)
      return act(async () => {
        const id = await store.create(input);
        if (onCreate) onCreate(id);
        else close();
      });
    const { title, notes, color, timing, reminderMinutes } = input;
    const projectChange =
      input.projectId !== undefined &&
      input.projectId !== (editorEvent.projectId ?? null)
        ? { projectId: input.projectId }
        : {};
    const previousTiming = editorEvent.timing;
    const changes = {
      ...(title !== editorEvent.title && { title }),
      ...(notes !== editorEvent.notes && { notes }),
      ...(color !== editorEvent.color && { color }),
      ...(reminders &&
        (reminderMinutes ?? null) !== (editorEvent.reminderMinutes ?? null) && {
          reminderMinutes: reminderMinutes ?? null,
        }),
      ...((timing.start !== previousTiming.start ||
        timing.end !== previousTiming.end ||
        timing.allDay !== previousTiming.allDay ||
        (!timing.allDay &&
          !previousTiming.allDay &&
          timing.timeZone !== previousTiming.timeZone)) && {
        timing,
      }),
    };
    if (scope === "series" && input.recurrence && editorEvent.recurrence) {
      if (!isEventSchedule({ timing, recurrence: null })) {
        setError(msg("Check event dates and times."));
        return Promise.resolve();
      }
      const { timing: changedTiming, ...metadata } = changes;
      const series: EventSeriesChanges = {
        ...metadata,
        ...projectChange,
      };
      const { frequency, interval, until } = input.recurrence;
      const previous = editorEvent.recurrence;
      const recurrence = {
        ...(frequency !== previous.frequency && { frequency }),
        ...(interval !== previous.interval && { interval }),
        ...(until !== previous.until && { until }),
      };
      if (changedTiming)
        series.timing = seriesTimingChange(previousTiming, timing);
      if (Object.keys(recurrence).length) series.recurrence = recurrence;
      setDraft(input);
      return previewSeries(series);
    }
    if (scope === "future") {
      const { recurrence } = input;
      const previous = editorEvent.recurrence;
      const recurrenceChanged =
        recurrence?.frequency !== previous?.frequency ||
        recurrence?.interval !== previous?.interval ||
        recurrence?.until !== previous?.until;
      setDraft(input);
      return previewFuture({
        ...changes,
        ...(recurrenceChanged && { recurrence }),
      });
    }
    return write(() =>
      recurring && occurrence
        ? store.updateOccurrence(
            editorEvent.id,
            occurrence.originalStart,
            changes,
          )
        : store.update(editorEvent.id, { ...changes, ...projectChange }),
    );
  }

  function choose(next: EventScope) {
    setScope(next);
    setError("");
    setDraft(undefined);
    if (mode === "choose-edit") setMode("editor");
    else if (next === "single") setMode("delete");
    else if (next === "future") void previewFuture(null);
    else void previewSeries(null);
  }

  const titles = {
    detail: original?.title,
    editor: original
      ? recurring
        ? msg("Edit {0}", eventScopes[scope].toLocaleLowerCase(locale))
        : msg("Edit event")
      : msg("New event"),
    "choose-edit": msg("Edit recurring event"),
    "choose-delete": msg("Delete recurring event"),
    delete: original?.title,
    "confirm-scope": confirmation?.editing
      ? msg("Confirm schedule change")
      : scope === "series"
        ? msg("Delete entire series")
        : msg("Delete this and future events"),
  };

  return (
    <Dialog
      ref={dialog}
      aria-labelledby={titleId}
      className="routine-dialog"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) close();
      }}
    >
      <div className="routine-dialog-content">
        <div className="flex items-start justify-between gap-3">
          <h2
            id={titleId}
            ref={heading}
            tabIndex={-1}
            className="wrap-anywhere text-xl font-semibold"
          >
            {mode === "editor" && copy ? msg("Duplicate event") : titles[mode]}
          </h2>
          <CloseDialogButton onClick={close} disabled={busy} />
        </div>
        {mode === "editor" && (
          <>
            {scope === "future" && occurrence && (
              <p className="mt-3 text-sm text-muted">
                {msg("Changes apply from the scheduled start on")}{" "}
                {plannedLabel(occurrence.originalStart)}.
              </p>
            )}
            {scope === "series" && (
              <p className="mt-3 text-sm text-muted">
                {msg(
                  "Changed fields apply to the entire series. Changing the start date shifts every date by the same number of days.",
                )}
              </p>
            )}
            <EventEditor
              original={copy ?? (editorEvent && { ...editorEvent, ...draft })}
              date={date}
              projects={projects}
              projectId={projectId}
              editProject={Boolean(copy) || !recurring || scope === "series"}
              reminders={reminders}
              editRecurrence={
                Boolean(copy) || !editorEvent || scope !== "single"
              }
              wholeSeries={scope === "series"}
              busy={busy}
              save={save}
              cancel={close}
            />
            {copy && (
              <p className="mt-2 text-sm text-muted">
                {msg(
                  "The copy starts at this occurrence without exceptions. You can add recurrence before saving.",
                )}
              </p>
            )}
          </>
        )}
        {(mode === "choose-edit" || mode === "choose-delete") && (
          <div className="mt-4 grid gap-3">
            <p>{msg("Which occurrences should change?")}</p>
            <div className="grid gap-2">
              {(Object.keys(eventScopes) as EventScope[]).map((option) => (
                <button
                  key={option}
                  type="button"
                  className="topbar-button min-h-10 justify-start px-3 text-left"
                  disabled={busy}
                  onClick={() => choose(option)}
                >
                  {eventScopes[option]}
                </button>
              ))}
              <button
                type="button"
                className="topbar-button justify-self-start px-3"
                disabled={busy}
                onClick={() => {
                  setError("");
                  setMode("detail");
                }}
              >
                {msg("Back")}
              </button>
            </div>
          </div>
        )}
        {mode === "confirm-scope" && confirmation && (
          <div className="mt-4 grid gap-3">
            <p>
              {confirmation.editing
                ? scope === "series"
                  ? msg("The schedule for these segments will change.")
                  : msg("The schedule will be replaced from the dates shown.")
                : scope === "series"
                  ? msg(
                      "All segments in the series will be deleted, including moved occurrences.",
                    )
                  : msg("The schedule will be removed from the dates shown.")}
            </p>
            <ul className="list-disc space-y-1 pl-5 text-sm">
              {confirmation.impact.segments.map(({ title, from }, index) => (
                <li key={index}>
                  {title} · {plannedLabel(from)}
                </li>
              ))}
            </ul>
            <p>
              {confirmation.impact.exceptions === 1
                ? msg("1 exception will be removed.")
                : msg(
                    "{0} exceptions will be removed.",
                    confirmation.impact.exceptions,
                  )}
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="topbar-button px-3"
                disabled={busy}
                onClick={() => {
                  setError("");
                  setMode(confirmation.editing ? "editor" : "choose-delete");
                }}
              >
                {msg("Back")}
              </button>
              <Button
                className={
                  confirmation.editing
                    ? undefined
                    : "bg-danger text-white hover:bg-danger/90"
                }
                disabled={busy}
                onClick={() =>
                  void write(() =>
                    confirmation.commit(confirmation.impact.revision),
                  )
                }
              >
                {confirmation.editing
                  ? msg("Confirm changes")
                  : scope === "series"
                    ? msg("Delete series")
                    : msg("Delete events")}
              </Button>
            </div>
          </div>
        )}
        {mode === "detail" && occurrence && (
          <div className="mt-3 grid gap-3">
            <p>{occurrenceLabel(occurrence)}</p>
            {!occurrence.event.timing.allDay &&
              occurrence.event.timing.timeZone !== calendarZone && (
                <p className="text-sm text-muted">
                  {msg("Event time zone:")} {occurrence.event.timing.timeZone}
                </p>
              )}
            {occurrence.event.recurrence && (
              <p className="text-sm text-muted">
                {msg("Repeat")}{" "}
                {frequencies[
                  occurrence.event.recurrence.frequency
                ].toLocaleLowerCase(locale)}
              </p>
            )}
            {projectName && (
              <p className="text-sm text-muted">
                {msg("Project ·")} {projectName}
              </p>
            )}
            {occurrence.event.notes && (
              <p className="wrap-anywhere whitespace-pre-wrap">
                {occurrence.event.notes}
              </p>
            )}
            {reminders && occurrence.event.reminderMinutes != null && (
              <>
                <p className="text-sm text-muted">
                  {occurrence.event.timing.allDay
                    ? msg(
                        "All-day reminder · {0}",
                        occurrence.event.reminderMinutes === 0
                          ? msg("09:00 local time")
                          : msg(
                              "{0} relative to 09:00",
                              reminderLabel(occurrence.event.reminderMinutes),
                            ),
                      )
                    : msg(
                        "Reminder · {0}",
                        reminderLabel(occurrence.event.reminderMinutes),
                      )}
                </p>
                <EventReminderPermission />
              </>
            )}
            <div className="flex flex-wrap gap-2">
              <Button
                onClick={() => setMode(recurring ? "choose-edit" : "editor")}
              >
                {msg("Edit")}
              </Button>
              <button
                type="button"
                className="topbar-button px-3 text-danger"
                onClick={() => setMode(recurring ? "choose-delete" : "delete")}
              >
                {msg("Delete")}
              </button>
            </div>
          </div>
        )}
        {mode === "delete" && original && (
          <div className="mt-3 grid gap-3">
            <p>
              {recurring
                ? msg(
                    "Cancel only this occurrence? The rest of the series will stay unchanged.",
                  )
                : msg("Delete this event?")}
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="topbar-button px-3"
                disabled={busy}
                onClick={() => {
                  setError("");
                  setMode("detail");
                }}
              >
                {msg("Back")}
              </button>
              <Button
                className="bg-danger text-white hover:bg-danger/90"
                disabled={busy}
                onClick={() =>
                  void write(() =>
                    recurring && occurrence
                      ? store.cancelOccurrence(
                          original.id,
                          occurrence.originalStart,
                        )
                      : store.remove(original.id),
                  )
                }
              >
                {recurring
                  ? msg("Cancel this occurrence")
                  : msg("Delete event")}
              </Button>
            </div>
          </div>
        )}
        {error && (
          <p role="alert" className="mt-3 text-sm text-danger">
            {error}
          </p>
        )}
      </div>
    </Dialog>
  );
}

function EventEditor({
  original,
  date,
  projects,
  projectId,
  editProject,
  reminders,
  editRecurrence,
  wholeSeries,
  busy,
  save,
  cancel,
}: {
  original?: EventInput & Partial<Pick<CalendarEvent, "groupId">>;
  date?: string;
  projects: Project[];
  projectId?: string;
  editProject: boolean;
  reminders: boolean;
  editRecurrence: boolean;
  wholeSeries: boolean;
  busy: boolean;
  save: (input: EventInput) => Promise<void>;
  cancel: () => void;
}) {
  const [allDay, setAllDay] = useState(original?.timing.allDay ?? false);
  const [frequency, setFrequency] = useState<EventRecurrence["frequency"] | "">(
    editRecurrence ? (original?.recurrence?.frequency ?? "") : "",
  );
  const [useColor, setUseColor] = useState(Boolean(original?.color));
  const [project, setProject] = useState(
    (original ? original.projectId : projectId) ?? "",
  );
  const [reminder, setReminder] = useState(original?.reminderMinutes ?? null);
  const [defaults] = useState(() => {
    const day = date ?? localStamp(new Date()).slice(0, 10);
    return { start: `${day}T09:00`, end: `${day}T10:00` };
  });
  const initial = original?.timing ?? defaults;
  const [startDate, setStartDate] = useState(initial.start.slice(0, 10));
  const [endDate, setEndDate] = useState(
    original?.timing.allDay
      ? shiftRoutineDate(initial.end, -1)
      : initial.end.slice(0, 10),
  );
  const [startTime, setStartTime] = useState(
    initial.start.slice(11) || "09:00",
  );
  const [endTime, setEndTime] = useState(initial.end.slice(11) || "10:00");
  const timeZone =
    original?.timing.allDay === false ? original.timing.timeZone : calendarZone;
  const field =
    "w-full rounded-md border border-line bg-paper px-2 py-1.5 text-foreground";

  return (
    <form
      className="mt-4 grid gap-3 text-sm"
      onSubmit={(event) => {
        event.preventDefault();
        const values = new FormData(event.currentTarget);
        const text = (name: string) => String(values.get(name) ?? "");
        void save({
          title: text("title").trim(),
          notes: text("notes").trim(),
          color: useColor ? text("color") : null,
          ...(editProject && { projectId: project || null }),
          ...(reminders && { reminderMinutes: reminder }),
          timing: allDay
            ? {
                allDay: true,
                start: startDate,
                end: shiftRoutineDate(endDate, 1),
              }
            : {
                allDay: false,
                start: `${startDate}T${startTime}`,
                end: `${endDate}T${endTime}`,
                timeZone,
              },
          recurrence: frequency
            ? {
                frequency,
                interval: Number(text("interval")),
                until: text("until") || null,
              }
            : null,
        });
      }}
    >
      <fieldset className="grid min-w-0 gap-3" disabled={busy}>
        <label className="grid gap-1">
          {msg("Title")}
          <input
            required
            autoFocus
            name="title"
            defaultValue={original?.title}
            className={field}
          />
        </label>
        {editProject && (
          <label className="grid gap-1">
            {original?.groupId || frequency
              ? msg("Series project")
              : msg("Project")}
            <ProjectSelect
              value={project}
              projects={projects}
              onChange={setProject}
            />
          </label>
        )}
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={allDay}
            onChange={(event) => setAllDay(event.target.checked)}
          />{" "}
          {msg("All day")}
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid min-w-0 gap-1">
            {msg("Start date")}
            <input
              required
              type="date"
              value={startDate}
              className={field}
              onChange={(event) => {
                const value = event.target.value;
                const shift =
                  (Date.parse(value) - Date.parse(startDate)) / 86_400_000;
                setStartDate(value);
                if (Number.isFinite(shift) && endDate)
                  setEndDate(shiftRoutineDate(endDate, shift));
              }}
            />
          </label>
          <label className="grid min-w-0 gap-1">
            {allDay ? msg("Last day") : msg("End date")}
            <input
              required
              type="date"
              min={startDate}
              max={allDay ? "9999-12-30" : undefined}
              value={endDate}
              className={field}
              onChange={(event) => setEndDate(event.target.value)}
            />
          </label>
          {!allDay && (
            <>
              <label className="grid gap-1">
                {msg("Start time")}
                <input
                  required
                  type="time"
                  value={startTime}
                  className={field}
                  onChange={(event) => setStartTime(event.target.value)}
                />
              </label>
              <label className="grid gap-1">
                {msg("End time")}
                <input
                  required
                  type="time"
                  value={endTime}
                  className={field}
                  onChange={(event) => setEndTime(event.target.value)}
                />
              </label>
            </>
          )}
        </div>
        {!allDay && (
          <p className="text-muted">
            {msg("Time zone:")} {timeZone}
          </p>
        )}
        {editRecurrence && (
          <label className="grid gap-1">
            {msg("Repeat")}
            <select
              className={field}
              value={frequency}
              onChange={(event) => {
                const value = event.target.value;
                setFrequency(
                  eventFrequencies.find((entry) => entry === value) ?? "",
                );
              }}
            >
              {!wholeSeries && (
                <option value="">{msg("Does not repeat")}</option>
              )}
              {eventFrequencies.map((entry) => (
                <option key={entry} value={entry}>
                  {frequencies[entry]}
                </option>
              ))}
            </select>
          </label>
        )}
        {frequency && (
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1">
              {frequency === "daily"
                ? msg("Every how many days")
                : frequency === "weekly"
                  ? msg("Every how many weeks")
                  : msg("Every how many months")}
              <input
                required
                type="number"
                name="interval"
                min="1"
                step="1"
                defaultValue={original?.recurrence?.interval ?? 1}
                className={field}
              />
            </label>
            <label className="grid gap-1">
              {msg("Last date (optional)")}
              <input
                type="date"
                name="until"
                min={wholeSeries ? undefined : startDate}
                defaultValue={original?.recurrence?.until ?? ""}
                className={field}
              />
            </label>
          </div>
        )}
        {frequency === "monthly" && Number(startDate.slice(8)) > 28 && (
          <p className="text-muted">
            {msg("Months without this day will be skipped.")}
          </p>
        )}
        {reminders && (
          <label className="grid gap-1">
            {msg("Reminder")}
            <select
              className={field}
              value={reminder ?? ""}
              onChange={(event) =>
                setReminder(
                  event.target.value === "" ? null : Number(event.target.value),
                )
              }
            >
              <option value="">{msg("No reminder")}</option>
              {reminderOptions.map((minutes) => (
                <option key={minutes} value={minutes}>
                  {allDay && minutes === 0
                    ? msg("At 09:00")
                    : reminderLabel(minutes)}
                </option>
              ))}
              {reminder !== null && !reminderOptions.includes(reminder) && (
                <option value={reminder}>{reminderLabel(reminder)}</option>
              )}
            </select>
          </label>
        )}
        {reminders && allDay && reminder !== null && (
          <p className="text-muted">
            {msg(
              "The reminder is based on 09:00 on the first day in this device's time zone.",
            )}
          </p>
        )}
        {reminders && reminder !== null && <EventReminderPermission />}
        <label className="grid gap-1">
          {msg("Notes (optional)")}
          <textarea
            name="notes"
            rows={2}
            defaultValue={original?.notes}
            className={field}
          />
        </label>
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={useColor}
              onChange={(event) => setUseColor(event.target.checked)}
            />{" "}
            {msg("Custom color")}
          </label>
          {useColor && (
            <input
              type="color"
              name="color"
              defaultValue={original?.color ?? "#6355b7"}
              aria-label={msg("Event color")}
            />
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="nav-link" onClick={cancel}>
            {msg("Cancel")}
          </button>
          <Button type="submit" data-quick-save>
            {busy ? msg("Saving…") : msg("Save event")}
          </Button>
        </div>
      </fieldset>
    </form>
  );
}
