import { msg, locale } from "./i18n";
import { Dialog } from "@/components/ui/dialog";
import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  routineProgress,
  shiftRoutineDate,
  type Project,
  type Routine,
  type RoutineCycle,
  type RoutineFrequency,
  type RoutineInput,
} from "@organify/core";
import type { TaskRepositories } from "@organify/storage";
import { Button } from "@/components/ui/button";
import {
  CloseDialogButton,
  DeleteConfirmation,
  RenameDialog,
} from "./app-overlays";
import { InterfaceIcon } from "./interface-icon";
import { Checklist, checkedCount, routineEntries } from "./routine-checklist";
import { DuplicateMenu } from "./duplicate-menu";
import { ProjectSelect } from "./task-controls";
import {
  useWorkspaceShortcuts,
  shortcutTarget,
  type ShortcutBindings,
} from "./workspace-shortcuts";

type Progress = ReturnType<typeof routineProgress>;
type RoutineEntry = Progress & { routine: Routine };
type RoutineAction =
  { type: "create" } | { type: "edit" | "rename" | "delete"; id: string };

const frequencyLabel = {
  daily: msg("Daily routine"),
  weekly: msg("Weekly routine"),
};
const dateFormat = new Intl.DateTimeFormat(locale, {
  day: "numeric",
  month: "long",
  timeZone: "UTC",
});
const historyFormat = new Intl.DateTimeFormat(locale, {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

function dateLabel(value: string) {
  return dateFormat.format(new Date(value));
}

function periodLabel(cycle: RoutineCycle, history = false) {
  const format = history ? historyFormat : dateFormat;
  const start = new Date(cycle.start);
  const last = new Date(shiftRoutineDate(cycle.end, -1));
  return +start === +last
    ? format.format(start)
    : format.formatRange(start, last);
}

function streakLabel(streak: number, frequency: RoutineFrequency) {
  if (frequency === "weekly")
    return streak === 1
      ? msg("1 week in a row")
      : msg("{0} weeks in a row", streak);
  return streak === 1
    ? msg("1 day in a row")
    : msg("{0} days in a row", streak);
}

function RoutineProgressBar({ cycle }: { cycle: RoutineCycle }) {
  const count = checkedCount(cycle);
  return (
    <span className="routine-progress">
      <progress
        aria-label={msg("Steps completed")}
        value={count}
        max={cycle.steps.length}
      />
      <span>
        {count} {msg("of")} {cycle.steps.length} {msg("steps")}
      </span>
    </span>
  );
}

function RoutineDialog({
  title,
  caption,
  children,
  busy,
  close,
}: {
  title: string;
  caption: string;
  children: ReactNode;
  busy: boolean;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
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
          <div className="min-w-0">
            <p className="routine-caption">
              <InterfaceIcon name="calendar" /> {caption}
            </p>
            <h2
              id={titleId}
              className="mt-2 text-2xl font-semibold wrap-anywhere"
            >
              {title}
            </h2>
          </div>
          <CloseDialogButton onClick={close} disabled={busy} />
        </div>
        {children}
      </div>
    </Dialog>
  );
}

function emptyStep() {
  return { id: crypto.randomUUID(), label: "" };
}

function RoutineEditor({
  entry,
  projects,
  projectId,
  busy,
  error,
  save,
  close,
}: {
  entry?: RoutineEntry;
  projects: Project[];
  projectId?: string;
  busy: boolean;
  error: string;
  save: (input: RoutineInput, original: RoutineInput) => void;
  close: () => void;
}) {
  const [original] = useState<RoutineInput>(() =>
    entry
      ? {
          name: entry.routine.name,
          projectId: entry.routine.projectId,
          ...entry.nextSchedule,
        }
      : { name: "", projectId, frequency: "daily", steps: [emptyStep()] },
  );
  const [draft, setDraft] = useState(original);
  function moveStep(index: number, direction: -1 | 1) {
    const steps = [...draft.steps];
    const [step] = steps.splice(index, 1);
    steps.splice(index + direction, 0, step);
    setDraft({ ...draft, steps });
  }

  return (
    <RoutineDialog
      title={entry ? msg("Edit routine") : msg("New routine")}
      caption="Checklist"
      busy={busy}
      close={close}
    >
      <form
        className="mt-5 space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (!busy) save(draft, original);
        }}
      >
        <label className="routine-field">
          {msg("Routine name")}
          <input
            autoFocus
            className="field"
            required
            value={draft.name}
            placeholder={msg("E.g. Weekly review")}
            onChange={(event) =>
              setDraft({ ...draft, name: event.target.value })
            }
          />
        </label>
        <label className="routine-field">
          {msg("Project")}
          <ProjectSelect
            value={draft.projectId ?? ""}
            projects={projects}
            onChange={(id) => setDraft({ ...draft, projectId: id || null })}
          />
        </label>
        <label className="routine-field">
          {msg("Frequency")}
          <select
            className="field"
            value={draft.frequency}
            onChange={(event) =>
              setDraft({
                ...draft,
                frequency: event.target.value === "weekly" ? "weekly" : "daily",
              })
            }
          >
            <option value="daily">{msg("Daily routine")}</option>
            <option value="weekly">{msg("Weekly routine")}</option>
          </select>
        </label>
        <fieldset className="grid gap-2">
          <legend className="mb-2 text-sm font-semibold">{msg("Steps")}</legend>
          {draft.steps.map((step, index) => (
            <div key={step.id} className="flex items-center gap-1">
              <input
                className="field min-w-0 flex-1"
                required
                aria-label={msg("Step {0}", index + 1)}
                placeholder={msg("Step {0}", index + 1)}
                value={step.label}
                onChange={(event) => {
                  const label = event.currentTarget.value;
                  setDraft({
                    ...draft,
                    steps: draft.steps.map((item) =>
                      item.id === step.id ? { ...item, label } : item,
                    ),
                  });
                }}
              />
              <button
                type="button"
                className="routine-icon-button"
                disabled={index === 0}
                aria-label={msg("Move step {0} up", index + 1)}
                onClick={() => moveStep(index, -1)}
              >
                <InterfaceIcon name="up" />
              </button>
              <button
                type="button"
                className="routine-icon-button"
                disabled={index === draft.steps.length - 1}
                aria-label={msg("Move step {0} down", index + 1)}
                onClick={() => moveStep(index, 1)}
              >
                <InterfaceIcon name="down" />
              </button>
              <button
                type="button"
                className="routine-icon-button"
                disabled={draft.steps.length === 1}
                aria-label={msg("Remove step {0}", index + 1)}
                onClick={() =>
                  setDraft({
                    ...draft,
                    steps: draft.steps.filter(({ id }) => id !== step.id),
                  })
                }
              >
                <InterfaceIcon name="trash" />
              </button>
            </div>
          ))}
          <button
            type="button"
            className="nav-link flex w-fit items-center gap-1.5 text-accent-ink"
            onClick={() =>
              setDraft({ ...draft, steps: [...draft.steps, emptyStep()] })
            }
          >
            <InterfaceIcon name="plus" /> {msg("Add step")}
          </button>
        </fieldset>
        {entry && (
          <p className="text-sm text-muted">
            {msg("Frequency and step changes apply on")}{" "}
            {dateLabel(entry.cycle.end)}.
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button
            className="border border-control-line bg-paper text-foreground hover:bg-panel"
            type="button"
            disabled={busy}
            onClick={close}
          >
            {msg("Cancel")}
          </Button>
          <Button type="submit" data-quick-save disabled={busy}>
            {entry ? msg("Save changes") : msg("Create routine")}
          </Button>
        </div>
      </form>
    </RoutineDialog>
  );
}

function RoutineDetail({
  entry,
  projectName,
  busy,
  error,
  check,
  pause,
  edit,
  rename,
  remove,
  close,
}: {
  entry: RoutineEntry;
  projectName?: string;
  busy: boolean;
  error: string;
  check: (id: string, checked: boolean) => void;
  pause: () => void;
  edit: () => void;
  rename: () => void;
  remove: () => void;
  close: () => void;
}) {
  const { routine, cycle, streak, history, nextPaused, started } = entry;
  const [historyLimit, setHistoryLimit] = useState(5);
  const pausePending = nextPaused !== cycle.paused;
  return (
    <RoutineDialog
      title={routine.name}
      caption={msg("Current period · {0}", frequencyLabel[cycle.frequency])}
      busy={busy}
      close={close}
    >
      <p className="mt-1 text-sm text-muted">{periodLabel(cycle)}</p>
      {projectName && (
        <p className="mt-1 text-sm text-muted">
          {msg("Project ·")} {projectName}
        </p>
      )}
      {cycle.paused || !started ? (
        <p className="my-5 rounded-lg bg-panel p-3 text-sm text-muted">
          {cycle.paused
            ? msg("Routine paused")
            : msg("Starts on {0}", dateLabel(cycle.start))}
        </p>
      ) : (
        <div className="my-5 space-y-2">
          <RoutineProgressBar cycle={cycle} />
          <Checklist cycle={cycle} busy={busy} onCheck={check} />
        </div>
      )}
      <div className="routine-streak-panel">
        <span className="routine-streak">
          <InterfaceIcon name="flame" /> {streakLabel(streak, cycle.frequency)}
        </span>
        <span className="text-xs text-muted">{msg("Current streak")}</span>
      </div>
      <h3 className="mt-5 mb-2 text-sm font-semibold">{msg("History")}</h3>
      {history.length ? (
        <>
          <ul>
            {history.slice(0, historyLimit).map((past) => (
              <li className="routine-history-row" key={past.start}>
                <span>{periodLabel(past, true)}</span>
                <strong
                  className={past.complete ? "text-success" : "text-muted"}
                >
                  {past.paused
                    ? msg("Paused")
                    : past.complete
                      ? msg("Completed")
                      : msg("Incomplete")}
                </strong>
              </li>
            ))}
          </ul>
          {history.length > historyLimit && (
            <button
              type="button"
              className="nav-link mt-1"
              onClick={() => setHistoryLimit(historyLimit + 10)}
            >
              {msg("View more cycles")}
            </button>
          )}
        </>
      ) : (
        <p className="text-sm text-muted">
          {msg("History will appear after the first cycle ends.")}
        </p>
      )}
      {pausePending && (
        <p className="mt-4 text-sm text-muted">
          {nextPaused ? msg("Paused") : msg("Resumes")} {msg("from")}{" "}
          {dateLabel(cycle.end)}.
        </p>
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm text-danger">
          {error}
        </p>
      )}
      <div className="mt-5 flex flex-wrap items-center gap-2">
        <Button
          className="border border-control-line bg-paper text-foreground hover:bg-panel"
          disabled={busy}
          onClick={edit}
        >
          {msg("Edit")}
        </Button>
        <Button
          className="border border-control-line bg-paper text-foreground hover:bg-panel"
          disabled={busy}
          onClick={rename}
        >
          {msg("Rename")}
        </Button>
        <Button
          className="border border-control-line bg-paper text-foreground hover:bg-panel"
          disabled={busy}
          onClick={pause}
        >
          {pausePending
            ? nextPaused
              ? msg("Cancel pause")
              : msg("Cancel resumption")
            : nextPaused
              ? msg("Resume")
              : msg("Pause")}
        </Button>
        <button
          type="button"
          className="routine-icon-button ml-auto text-danger"
          disabled={busy}
          aria-label={msg("Delete routine")}
          onClick={remove}
        >
          <InterfaceIcon name="trash" />
        </button>
      </div>
    </RoutineDialog>
  );
}

export function RoutinesWorkspace({
  mode,
  workspaceName,
  routines,
  projects,
  projectId,
  editAfterCreate = false,
  now,
  store,
  openRoutines,
  bindings,
}: {
  mode: "today" | "routines";
  workspaceName?: string;
  routines: Routine[];
  projects: Project[];
  projectId?: string;
  editAfterCreate?: boolean;
  now: number;
  store: TaskRepositories["routines"];
  openRoutines: () => void;
  bindings?: ShortcutBindings;
}) {
  const [selectedId, setSelectedId] = useState<string>();
  const [action, setAction] = useState<RoutineAction>();
  const [expanded, setExpanded] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const {
    entries,
    active,
    pending: today,
  } = routineEntries(
    routines.filter((routine) => !projectId || routine.projectId === projectId),
    now,
  );
  const ordered = [...entries].sort(
    (a, b) => Number(a.cycle.paused) - Number(b.cycle.paused),
  );
  const todayTitle = useId();
  const selected = entries.find(({ routine }) => routine.id === selectedId);
  const actionRoutine =
    action &&
    action.type !== "create" &&
    routines.find(({ id }) => id === action.id);
  const actionEntry = actionRoutine
    ? { routine: actionRoutine, ...routineProgress(actionRoutine, now) }
    : undefined;

  function openAction(next: RoutineAction) {
    setError("");
    setAction(next);
  }

  useWorkspaceShortcuts(bindings, (shortcut) => {
    if (shortcut === "sidebar" || shortcut === "mark" || shortcut === "tag")
      return;
    if (busy) return;
    if (shortcut === "create") {
      if (mode !== "routines") return;
      openAction({ type: "create" });
      return true;
    }
    const hovered = shortcutTarget("routine");
    const id = hovered?.dataset.routineShortcut;
    if (!id || !entries.some(({ routine }) => routine.id === id)) return;
    if (shortcut === "duplicate") duplicateRoutine(id);
    else openAction({ type: shortcut, id });
    return true;
  });

  async function write(operation: () => Promise<unknown>) {
    setError("");
    setBusy(true);
    try {
      await operation();
      return true;
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : msg("Could not save routine."),
      );
      return false;
    } finally {
      setBusy(false);
    }
  }

  function duplicateRoutine(id: string) {
    const entry = entries.find(({ routine }) => routine.id === id);
    if (!entry || busy) return;
    void write(() =>
      store.create({
        name: entry.routine.name + msg(" (copy)"),
        projectId: entry.routine.projectId,
        frequency: entry.nextSchedule.frequency,
        steps: entry.nextSchedule.steps.map((step) => ({
          id: crypto.randomUUID(),
          label: step.label,
        })),
      }),
    );
  }

  function check(
    { routine, cycle }: RoutineEntry,
    id: string,
    checked: boolean,
  ) {
    void write(() => store.setStep(routine.id, cycle.start, id, checked));
  }

  function closeDetail() {
    setError("");
    setSelectedId(undefined);
  }

  function closeAction() {
    setError("");
    setAction(undefined);
  }

  const dialogs = (
    <>
      {(action?.type === "create" ||
        (action?.type === "edit" && actionEntry)) && (
        <RoutineEditor
          key={actionEntry?.routine.id ?? "create"}
          entry={actionEntry}
          projects={projects}
          projectId={projectId}
          busy={busy}
          error={error}
          close={closeAction}
          save={async (input, original) => {
            if (!actionEntry) {
              await write(async () => {
                const id = await store.create(input);
                if (editAfterCreate) openAction({ type: "edit", id });
                else closeAction();
              });
              return;
            }
            const { name, projectId, ...schedule } = input;
            const changedSchedule =
              schedule.frequency !== original.frequency ||
              JSON.stringify(schedule.steps) !== JSON.stringify(original.steps);
            if (
              await write(() =>
                store.update(actionEntry.routine.id, {
                  name: name === original.name ? undefined : name,
                  projectId:
                    (projectId ?? null) === (original.projectId ?? null)
                      ? undefined
                      : (projectId ?? null),
                  schedule: changedSchedule ? schedule : undefined,
                }),
              )
            )
              closeAction();
          }}
        />
      )}
      {action?.type === "rename" && actionEntry && (
        <RenameDialog
          key={actionEntry.routine.id}
          title={msg("Rename routine")}
          name={actionEntry.routine.name}
          close={closeAction}
          save={(name) => store.update(actionEntry.routine.id, { name })}
        />
      )}
      {action?.type === "delete" && actionEntry && (
        <DeleteConfirmation
          title={msg("Delete routine")}
          confirmLabel={msg("Delete routine")}
          onCancel={closeAction}
          onConfirm={async () => {
            await store.remove(actionEntry.routine.id);
            closeAction();
            if (actionEntry.routine.id === selectedId) closeDetail();
          }}
        >
          {msg("This will remove “")}
          {actionEntry.routine.name}
          {msg("” and its history.")}
        </DeleteConfirmation>
      )}
    </>
  );

  if (mode === "today") {
    if (!today.length) return null;
    return (
      <section className="today-routines" aria-labelledby={todayTitle}>
        <div className="routine-summary">
          <span className="routine-symbol">
            <InterfaceIcon name="sparkles" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 id={todayTitle} className="text-sm font-semibold">
              {msg("Pending routines")}
              {workspaceName && ` · ${workspaceName}`}
            </h2>
            <p className="text-xs text-muted">
              {active.length - today.length} {msg("of")} {active.length}{" "}
              {msg("completed")}
            </p>
          </div>
          <button
            type="button"
            className="nav-link shrink-0"
            onClick={openRoutines}
          >
            {msg("View routines")}
          </button>
        </div>
        <ul>
          {today.map((entry) => {
            const { routine, cycle } = entry;
            const open = expanded === routine.id;
            return (
              <li
                key={routine.id}
                data-routine-shortcut={routine.id}
                className="border-t border-line"
              >
                <button
                  type="button"
                  className="today-routine-toggle"
                  aria-expanded={open}
                  onClick={() => setExpanded(open ? undefined : routine.id)}
                >
                  <span className="min-w-0 flex-1 font-medium wrap-anywhere">
                    {routine.name}
                  </span>
                  <span className="text-muted">
                    {checkedCount(cycle)} {msg("of")} {cycle.steps.length}
                  </span>
                  <InterfaceIcon
                    name="chevron"
                    className={open ? "size-4" : "size-4 -rotate-90"}
                  />
                </button>
                {open && (
                  <div className="px-3 pb-3">
                    <Checklist
                      cycle={cycle}
                      busy={busy}
                      onCheck={(id, checked) => check(entry, id, checked)}
                    />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        {error && (
          <p role="alert" className="px-4 pb-3 text-sm text-danger">
            {error}
          </p>
        )}
        {dialogs}
      </section>
    );
  }

  return (
    <section aria-label={msg("My routines")}>
      <div className="routine-summary routine-overview">
        <span className="routine-symbol">
          <InterfaceIcon name="calendar" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">
            {active.length}{" "}
            {active.length === 1
              ? msg("active routine")
              : msg("active routines")}
          </p>
          <p className="text-xs text-muted">
            {active.filter(({ cycle }) => cycle.complete).length}{" "}
            {msg("completed this cycle")}
          </p>
        </div>
        <Button onClick={() => openAction({ type: "create" })}>
          <InterfaceIcon name="plus" /> {msg("New routine")}
        </Button>
      </div>
      {ordered.length ? (
        <div className="routine-grid">
          {ordered.map(({ routine, cycle, streak, nextPaused }) => (
            <div
              key={routine.id}
              className="relative min-w-0"
              data-routine-shortcut={routine.id}
            >
              <button
                type="button"
                className="routine-card h-full w-full"
                onClick={() => {
                  setError("");
                  setSelectedId(routine.id);
                }}
              >
                <span className="flex items-center justify-between gap-2 pr-9">
                  <span
                    className={`routine-symbol ${cycle.frequency === "weekly" ? "routine-symbol-weekly" : ""}`}
                  >
                    <InterfaceIcon name="calendar" />
                  </span>
                  <span className="text-xs text-muted">
                    {cycle.paused
                      ? msg("Paused")
                      : nextPaused
                        ? msg("Pause scheduled")
                        : cycle.complete
                          ? msg("Complete")
                          : ""}
                  </span>
                </span>
                <span className="mt-3 block text-xs text-muted">
                  {frequencyLabel[cycle.frequency]} ·{" "}
                  {cycle.frequency === "weekly"
                    ? msg("Every Monday")
                    : msg("Daily")}
                </span>
                <span className="mt-1 block text-base font-semibold wrap-anywhere">
                  {routine.name}
                </span>
                <span className="my-3 block">
                  <RoutineProgressBar cycle={cycle} />
                </span>
                <span className="routine-card-footer routine-streak">
                  <InterfaceIcon name="flame" />{" "}
                  {streakLabel(streak, cycle.frequency)}
                </span>
              </button>
              <DuplicateMenu
                className="absolute top-3 right-3"
                name={routine.name}
                label={msg("Duplicate routine")}
                disabled={busy}
                duplicate={() => duplicateRoutine(routine.id)}
              />
            </div>
          ))}
        </div>
      ) : (
        <p className="routine-empty">
          {msg("Create a daily or weekly routine to get started.")}
        </p>
      )}

      {selected && (
        <RoutineDetail
          key={selected.routine.id}
          entry={selected}
          projectName={
            projects.find(({ id }) => id === selected.routine.projectId)?.name
          }
          busy={busy}
          error={error}
          check={(id, checked) => check(selected, id, checked)}
          pause={() => {
            void write(() =>
              store.setPaused(selected.routine.id, !selected.nextPaused),
            );
          }}
          edit={() => openAction({ type: "edit", id: selected.routine.id })}
          rename={() => openAction({ type: "rename", id: selected.routine.id })}
          remove={() => openAction({ type: "delete", id: selected.routine.id })}
          close={closeDetail}
        />
      )}
      {dialogs}
    </section>
  );
}
