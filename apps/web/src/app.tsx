import { msg, locale } from "./i18n";
import {
  workspaceDestination,
  type WorkspaceNavigationMode,
  type WorkspaceRoute,
} from "./workspace-navigation";
import { Dropdown } from "@/components/ui/dropdown";
import { Dialog } from "@/components/ui/dialog";
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type PointerEvent,
  type ReactNode,
  type RefObject,
} from "react";
import {
  eventOccurrenceForReminder,
  taskDuration,
  taskDurationFields,
  type Id,
  type Appearance,
  type Inbox,
  type Item,
  type ItemChanges,
  type EventOccurrence,
  type Project,
  type Status,
} from "@organify/core";
import type { TaskRepositories, TaskSnapshot } from "@organify/storage";
import { Button } from "@/components/ui/button";
import { TaskMoveQueue } from "./task-move-queue";
import type { MoveSpace } from "./task-move";
import { MoveTaskDialog } from "./move-task-dialog";
import {
  allSpacesId,
  combineWorkspaces,
  overviewStatus,
  useSharedSnapshots,
  viewId,
  type TaskSource,
  type WorkspaceData,
} from "./workspace-overview";
import {
  buildBatchDateChanges,
  buildBatchTagChanges,
  type BatchDateChange,
} from "./batch-tasks";
import { BatchTasksDialog } from "./batch-tasks-dialog";
import { Confirmation } from "./confirmation";
import { Board } from "./board";
import { BoardDialog, Tags, TagPicker, type TagProps } from "./task-tags";
import { QuickTags, type QuickTagTarget } from "./quick-tags";
import { CalendarView, type CalendarPosition } from "./calendar-view";
import {
  AppControls,
  type SettingsSection,
  StartupDialog,
  CloseDialogButton,
  DeleteConfirmation,
  RenameDialog,
} from "./app-overlays";
import { BlockNotes } from "./block-notes";
import { createNoteDraft } from "./note-draft";
import { BackToTop } from "./back-to-top";
import { sortTasks, type TaskSort } from "./task-sort";
import {
  DesktopWindowControls,
  FloatButton,
  desktopWindow,
  openFloatingView,
  readFloatingView,
} from "./desktop-windows";
import {
  cancelReminder,
  cancelReminders,
  isAndroid,
  isEventReminderId,
  reconcileEventReminders,
  reminderPermissionEvent,
  reminderTime,
  scheduleReminder,
  watchReminders,
} from "./reminders";
import { usePushState } from "./pwa-settings";
import {
  calendarZone,
  matchesTaskInbox,
  latestTaskStart,
  tasksForDay,
  localStamp,
  repeatOptions,
  scheduleChanges,
} from "./calendar-schedule";
import { parseCapture } from "./quick-capture";
import {
  ProjectSelect,
  StatusSelect,
  statusLabels,
  TaskField,
  TaskStatusIcon,
} from "./task-controls";
import { ProjectCreationDialog } from "./project-creation-dialog";
import { SidebarProjectList } from "./sidebar-project-list";
import { christmasSeason } from "./christmas";
import { ChristmasScene } from "./christmas-scene";
import { ProjectOrderDialog } from "./project-order-dialog";
import { projectGroups, orderById, toggleId } from "./sidebar-projects";
import { InterfaceIcon } from "./interface-icon";
import { RoutinesWorkspace } from "./routines";
import {
  EventDialog,
  EventsAgenda,
  type EventDialogAction,
  type EventShortcutAction,
} from "./events";
import { applyTheme, readDarkMode, themeStorageKey } from "./theme";
import { useTaskSwipe } from "./task-swipe";
import {
  useWorkspacePreferences,
  useWorkspaceShortcuts,
  shortcutTarget,
  type ShortcutAction,
  type ShortcutBindings,
} from "./workspace-shortcuts";
import { useCompactNavigation, WorkspaceSidebar } from "./workspace-sidebar";
import { inboxes, taskLayouts, useViewPreferences } from "./view-preferences";
import {
  useSharedWorkspaces,
  WorkspacePicker,
  type WorkspacePickerHandle,
} from "./shared-workspaces";
import { RoutineWidget } from "./dashboard-routines";
import { HomeDashboard } from "./home-dashboard";
import type { WorkspaceSession } from "./workspace-connection";
import {
  legacyDatabase,
  personalRepositoriesFor,
  readActiveAccount,
  rememberActiveAccount,
  type ActiveAccount,
} from "./account-databases";
import { useSyncSettings } from "./sync-settings";
import { CloudIntro, CloudPanel, CloudShortcut } from "./cloud-panel";
import { useCloudUsage } from "./cloud-usage";
import {
  DataTransferSettings,
  type TransferDestination,
} from "./data-transfer";

const inboxIcons = {
  all: "inbox",
  today: "sun",
  "in-progress": "clock",
  upcoming: "calendar",
  undated: "clock",
} as const;
const taskDurationLabels = {
  estimatedMinutes: msg("Estimated duration"),
  spentMinutes: msg("Time spent"),
};
const layouts = taskLayouts;
type Layout = (typeof layouts)[number]["id"];
const todayFormat = new Intl.DateTimeFormat(locale, { dateStyle: "full" });
function formatToday(date: Date) {
  const day = todayFormat.format(date);
  return day.charAt(0).toLocaleUpperCase(locale) + day.slice(1);
}

function closeDisclosure(target: HTMLElement) {
  const disclosure = target.closest("details");
  disclosure?.querySelector("summary")?.focus();
  disclosure?.removeAttribute("open");
}

function dateLabel(
  item: Item,
  date = item.start ?? item.due,
): string | undefined {
  if (!date) return;
  return new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: item.allDay ? undefined : "short",
  }).format(new Date(date));
}

type TaskMode = "preview" | "edit" | "created";

function TaskDetail({
  tagProps,
  item,
  hideTags,
  toggleDone,
  workspaceName,
  moveWorkspace,
  documents,
  autoSaveNotes,
  shared,
  database,
  projects,
  initialMode,
  bindings,
  onShortcut,
  save,
  remove,
  close,
  feedback,
  float,
  floating = false,
}: {
  item: Item;
  hideTags: boolean;
  toggleDone: () => Promise<boolean>;
  workspaceName?: string;
  moveWorkspace?: () => void;
  tagProps: TagProps;
  documents: TaskRepositories["documents"];
  autoSaveNotes: boolean;
  shared: boolean;
  database: string;
  projects: Project[];
  initialMode: TaskMode;
  bindings?: ShortcutBindings;
  onShortcut: (action: ShortcutAction, anchor: HTMLElement) => boolean | void;
  save: (changes: ItemChanges, documentUpdate?: Uint8Array) => Promise<boolean>;
  remove: () => void;
  close: () => void;
  feedback: ReactNode;
  float?: () => void;
  floating?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const formId = useId();
  const titleInput = useRef<HTMLInputElement>(null);
  const dialogHeading = useRef<HTMLHeadingElement>(null);
  const drag = useRef<{
    pointerX: number;
    pointerY: number;
    x: number;
    y: number;
    bounds: DOMRect;
  }>(null);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [editing, setEditing] = useState(initialMode !== "preview");
  const done = item.status === "done";
  const completionLabel = done ? msg("Reopen task") : msg("Complete task");
  const noteDraft = useMemo(() => createNoteDraft(documents), [documents]);
  const [noteSession, setNoteSession] = useState(0);
  const [title, setTitle] = useState<string>();
  const [projectId, setProjectId] = useState<string>();
  const [tagIds, setTagIds] = useState<Id[]>();
  const selectedTitle = title ?? item.title;
  const selectedProject = projectId ?? item.projectId ?? "";
  const scheduled = item.start ?? item.due;
  const local = scheduled ? localStamp(new Date(scheduled)) : "";
  const [date, setDate] = useState<string | undefined>();
  const [time, setTime] = useState<string | undefined>();
  const [recurrence, setRecurrence] = useState<string | undefined>();
  const [durationDraft, setDurationDraft] = useState<
    Partial<Record<(typeof taskDurationFields)[number], string>>
  >({});
  const selectedDate = date ?? local.slice(0, 10);
  const selectedTime = time ?? (item.allDay ? "" : local.slice(11, 16));
  const selectedRecurrence = recurrence ?? item.recurrence ?? "";
  const [saving, setSaving] = useState(false);
  const [reminderDraft, setReminderDraft] = useState<string>();
  const [reminderError, setReminderError] = useState("");
  const push = usePushState();
  const project = projects.find(({ id }) => id === item.projectId);
  const reminder = shared ? undefined : reminderTime(item.id, database);
  const currentReminder = reminder
    ? localStamp(new Date(reminder)).slice(0, 16)
    : "";

  useLayoutEffect(() => {
    const modal = dialog.current;
    modal?.showModal();
    return () => modal?.close();
  }, []);

  useLayoutEffect(() => {
    if (editing) titleInput.current?.focus();
    else dialogHeading.current?.focus();
  }, [editing]);

  useEffect(() => {
    function resetPosition() {
      drag.current = null;
      setPosition({ x: 0, y: 0 });
    }
    window.addEventListener("resize", resetPosition);
    return () => window.removeEventListener("resize", resetPosition);
  }, []);

  useEffect(() => {
    if (!floating || !desktopWindow) return;
    let active = true;
    const subscription = window.__TAURI__?.event?.listen(
      "edit-task",
      () => {
        if (active) setEditing(true);
      },
      { target: desktopWindow.label },
    );
    void subscription?.catch(console.error);
    return () => {
      active = false;
      void subscription?.then((unlisten) => unlisten()).catch(console.error);
    };
  }, [floating]);

  function moveDialog(event: PointerEvent<HTMLDivElement>) {
    const origin = drag.current;
    if (!origin) return;
    const { bounds } = origin;
    const dx = Math.max(
      8 - bounds.left,
      Math.min(
        window.innerWidth - 8 - bounds.right,
        event.clientX - origin.pointerX,
      ),
    );
    const dy = Math.max(
      8 - bounds.top,
      Math.min(
        window.innerHeight - 8 - bounds.bottom,
        event.clientY - origin.pointerY,
      ),
    );
    setPosition({ x: origin.x + dx, y: origin.y + dy });
  }

  function changeMode(next: boolean) {
    noteDraft.reset();
    setNoteSession((session) => session + 1);
    setTitle(undefined);
    setProjectId(undefined);
    setTagIds(undefined);
    setDate(undefined);
    setTime(undefined);
    setRecurrence(undefined);
    setDurationDraft({});
    setReminderDraft(undefined);
    setReminderError("");
    setPosition({ x: 0, y: 0 });
    setEditing(next);
  }

  useWorkspaceShortcuts(
    editing || saving ? undefined : bindings,
    (action) => {
      if (action === "edit") {
        changeMode(true);
        return true;
      }
      if (dialogHeading.current)
        return onShortcut(action, dialogHeading.current);
    },
    dialog,
  );

  function finishEditing() {
    if (initialMode === "created") dismiss();
    else changeMode(false);
  }

  function dismiss() {
    if (!floating) dialog.current?.close();
    close();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setReminderError("");
    const reminderChanged =
      reminderDraft !== undefined && reminderDraft !== currentReminder;
    const reminderAt = reminderDraft
      ? new Date(reminderDraft).getTime()
      : undefined;
    if (
      reminderChanged &&
      reminderAt !== undefined &&
      (!Number.isFinite(reminderAt) || reminderAt <= Date.now())
    ) {
      setReminderError(msg("Choose a future date and time for the reminder."));
      return;
    }
    setSaving(true);
    try {
      const dateOrTimeEdited = date !== undefined || time !== undefined;
      const start = selectedDate
        ? new Date(selectedDate + "T" + (selectedTime || "00:00"))
        : undefined;
      const schedule = dateOrTimeEdited
        ? scheduleChanges(item, start, !selectedTime, selectedRecurrence)
        : recurrence !== undefined
          ? { recurrence: selectedRecurrence || undefined }
          : {};
      const durations: ItemChanges = {};
      for (const field of taskDurationFields) {
        const value = durationDraft[field];
        if (value !== undefined)
          durations[field] = value ? Number(value) : undefined;
      }
      if (
        !(await save(
          {
            ...(title !== undefined && { title }),
            ...(projectId !== undefined && {
              projectId: projectId || undefined,
            }),
            ...schedule,
            ...durations,
            ...(tagIds && { tagIds }),
          },
          noteDraft.update(),
        ))
      )
        return;
      if (reminderChanged) {
        try {
          if (reminderAt === undefined) await cancelReminder(item.id, database);
          else await scheduleReminder(item.id, reminderAt, database);
        } catch (error) {
          const message =
            error instanceof Error
              ? error.message
              : msg("Could not save the reminder.");
          setReminderError(
            msg(
              "Task saved, but the reminder could not be updated. {0}",
              message,
            ),
          );
          return;
        }
      }
      finishEditing();
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      ref={dialog}
      style={{ transform: `translate(${position.x}px, ${position.y}px)` }}
      className={
        floating
          ? "m-0 h-dvh max-h-none w-full max-w-none overflow-y-auto bg-paper text-foreground"
          : "m-auto max-h-[calc(100dvh-2rem)] w-[min(42rem,calc(100%-2rem))] overflow-y-auto rounded-xl border border-line bg-paper text-foreground shadow-xl backdrop:bg-black/35"
      }
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        if (!saving) dismiss();
      }}
    >
      <div
        className={`sticky top-0 z-10 flex items-start justify-between gap-2 border-b border-line bg-paper px-5 py-4 ${floating ? "" : "sm:cursor-grab sm:select-none"}`}
        onPointerDown={(event) => {
          if (
            floating ||
            event.pointerType !== "mouse" ||
            event.button !== 0 ||
            (event.target as Element).closest("button")
          )
            return;
          const bounds = dialog.current?.getBoundingClientRect();
          if (!bounds) return;
          drag.current = {
            ...position,
            bounds,
            pointerX: event.clientX,
            pointerY: event.clientY,
          };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={moveDialog}
        onLostPointerCapture={() => {
          drag.current = null;
        }}
      >
        <div className="min-w-0">
          <div className="flex items-start gap-2">
            {!editing && (
              <button
                type="button"
                className="group -m-2 grid size-11 shrink-0 place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-primary"
                aria-label={completionLabel}
                title={completionLabel}
                aria-pressed={done}
                disabled={saving}
                onClick={async () => {
                  setSaving(true);
                  try {
                    await toggleDone();
                  } finally {
                    setSaving(false);
                  }
                }}
              >
                <span className="grid size-6 place-items-center rounded-full border-2 border-control-line text-muted/50 group-hover:border-primary group-hover:text-primary group-aria-pressed:border-primary group-aria-pressed:bg-success-tint group-aria-pressed:text-success">
                  <InterfaceIcon name="check" className="size-4 stroke-3" />
                </span>
              </button>
            )}
            <h2
              ref={dialogHeading}
              tabIndex={-1}
              id={titleId}
              className={`min-w-0 text-xl font-semibold wrap-anywhere outline-none ${!editing && done ? "text-muted line-through" : ""}`}
            >
              {editing ? msg("Edit task") : item.title}
            </h2>
          </div>
          {!editing && (
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted">
              {workspaceName && (
                <span className="font-semibold text-accent-ink">
                  {workspaceName}
                </span>
              )}
              {project && (
                <span className="project-tag">
                  <span
                    aria-hidden="true"
                    className="project-dot"
                    style={{ backgroundColor: project.color }}
                  />
                  {project.name}
                </span>
              )}
              {scheduled && (
                <span className="inline-flex items-center gap-1">
                  <InterfaceIcon name="calendar" />
                  {dateLabel(item)}
                </span>
              )}
              <span>{statusLabels[item.status]}</span>
              {taskDurationFields.map((field) => {
                const minutes = taskDuration(item, field);
                return minutes === undefined ? null : (
                  <span key={field} className="inline-flex items-center gap-1">
                    <InterfaceIcon name="clock" />
                    {taskDurationLabels[field]}: {minutes} min
                  </span>
                );
              })}
            </div>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {!editing && float && (
            <FloatButton
              label={msg("Open task in a separate window")}
              onClick={float}
            />
          )}
          {!floating && (
            <CloseDialogButton onClick={dismiss} disabled={saving} />
          )}
        </div>
      </div>
      <div className="p-5">
        {feedback}
        {!editing && !hideTags && item.tagIds.length > 0 && (
          <div className="mb-3">
            <Tags tags={tagProps.tags} ids={item.tagIds} />
          </div>
        )}
        {editing && (
          <form
            id={formId}
            className="grid grid-cols-1 gap-3 sm:grid-cols-2"
            onSubmit={submit}
          >
            <TaskField
              label={msg("Title")}
              resetLabel={msg("Restore saved title")}
              onReset={() => setTitle(undefined)}
              disabled={selectedTitle === item.title || saving}
              className="sm:col-span-2"
            >
              <input
                ref={titleInput}
                className="field"
                value={selectedTitle}
                required
                onChange={(event) => setTitle(event.target.value)}
              />
            </TaskField>
            <TaskField
              label={msg("Project")}
              resetLabel={msg("Remove project")}
              onReset={() => setProjectId("")}
              disabled={!selectedProject || saving}
            >
              <ProjectSelect
                value={selectedProject}
                onChange={setProjectId}
                projects={projects}
              />
            </TaskField>
            <TaskField
              label={msg("Date")}
              resetLabel={msg("Remove date")}
              onReset={() => {
                setDate("");
                setTime("");
                setRecurrence("");
              }}
              disabled={!selectedDate || saving}
            >
              <input
                type="date"
                className="field min-w-0"
                value={selectedDate}
                onChange={(event) => setDate(event.target.value)}
              />
            </TaskField>
            <TaskField
              label={msg("Time (optional)")}
              resetLabel={msg("Remove time")}
              onReset={() => setTime("")}
              disabled={!selectedDate || !selectedTime || saving}
            >
              <input
                type="time"
                className="field min-w-0"
                value={selectedDate ? selectedTime : ""}
                disabled={!selectedDate}
                onChange={(event) => setTime(event.target.value)}
              />
            </TaskField>
            <TaskField
              label={msg("Repeat")}
              resetLabel={msg("Remove recurrence")}
              onReset={() => setRecurrence("")}
              disabled={!selectedDate || !selectedRecurrence || saving}
            >
              <select
                className="field min-w-0"
                disabled={!selectedDate}
                value={selectedDate ? selectedRecurrence : ""}
                onChange={(event) => setRecurrence(event.target.value)}
              >
                {repeatOptions.map(({ value, label }) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </TaskField>
            {selectedDate && selectedRecurrence && (
              <p className="text-sm text-muted sm:col-span-2">
                {msg("Changes apply to the entire series.")}
              </p>
            )}
            {taskDurationFields.map((field) => {
              const value =
                durationDraft[field] ?? taskDuration(item, field) ?? "";
              const change = (value: string) =>
                setDurationDraft((draft) => ({ ...draft, [field]: value }));
              return (
                <TaskField
                  key={field}
                  label={taskDurationLabels[field] + " (min)"}
                  resetLabel={msg(
                    "Remove {0}",
                    taskDurationLabels[field].toLowerCase(),
                  )}
                  disabled={value === "" || saving}
                  onReset={() => change("")}
                >
                  <input
                    type="number"
                    inputMode="numeric"
                    className="field min-w-0"
                    min={field === "estimatedMinutes" ? 1 : 0}
                    max={Number.MAX_SAFE_INTEGER}
                    step={1}
                    value={value}
                    disabled={saving}
                    onChange={(event) => change(event.target.value)}
                  />
                </TaskField>
              );
            })}
            <div className="sm:col-span-2">
              <TagPicker
                {...tagProps}
                ids={tagIds ?? item.tagIds}
                change={setTagIds}
              />
            </div>
          </form>
        )}
        <BlockNotes
          key={noteSession}
          id={item.id}
          legacy={item.notes}
          documents={
            editing && !autoSaveNotes ? noteDraft.documents : documents
          }
          editable={editing && !saving}
          draft={!autoSaveNotes}
        />
        {!shared &&
          (editing ? (
            <div className="mt-4 grid gap-2 border-t border-line pt-4 text-sm">
              <TaskField
                label={msg("Reminder on this device")}
                resetLabel={msg("Remove reminder")}
                disabled={!(reminderDraft ?? currentReminder) || saving}
                onReset={() => {
                  setReminderDraft("");
                  setReminderError("");
                }}
              >
                <input
                  className="field min-w-0"
                  type="datetime-local"
                  form={formId}
                  value={reminderDraft ?? currentReminder}
                  onChange={(event) => setReminderDraft(event.target.value)}
                  disabled={saving}
                />
              </TaskField>
              <p className="text-muted">
                {isAndroid
                  ? msg("Android may delay notifications to save battery.")
                  : push.enabled
                    ? msg("You'll get notified even if you close the app.")
                    : push.availability === "native"
                      ? msg("Keep the app open to receive the notification.")
                      : msg(
                          "Keep the app open or enable background notifications in Settings.",
                        )}
              </p>
              {reminderError && (
                <p role="alert" className="text-danger">
                  {reminderError}
                </p>
              )}
            </div>
          ) : (
            reminder !== undefined && (
              <p className="mt-3 flex items-center gap-2 rounded-md bg-panel p-3 text-sm text-muted">
                <InterfaceIcon name="clock" className="size-4 shrink-0" />
                {msg("Reminder on this device:")}{" "}
                {new Date(reminder).toLocaleString(locale)}
              </p>
            )
          ))}
        <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-line pt-4">
          {editing ? (
            <>
              <button
                type="button"
                className="nav-link"
                disabled={saving}
                onClick={finishEditing}
              >
                {msg("Cancel")}
              </button>
              <Button
                key="save"
                data-quick-save
                className="gap-1.5"
                type="submit"
                form={formId}
                disabled={saving}
              >
                <InterfaceIcon name="save" />
                {msg("Save")}
              </Button>
            </>
          ) : (
            <>
              {moveWorkspace && (
                <button
                  type="button"
                  className="nav-link mr-auto flex items-center gap-1.5"
                  disabled={saving}
                  onClick={moveWorkspace}
                >
                  <InterfaceIcon name="move" />
                  {msg("Move to another workspace")}
                </button>
              )}
              <button type="button" className="nav-link" onClick={dismiss}>
                {msg("Close")}
              </button>
              <Button
                key="edit"
                type="button"
                className="gap-1.5"
                onClick={(event) => {
                  event.preventDefault();
                  changeMode(true);
                }}
              >
                <InterfaceIcon name="edit" />
                {msg("Edit task")}
              </Button>
              <Button
                type="button"
                className="gap-1.5 bg-danger-button text-white hover:bg-danger-button/90"
                onClick={remove}
              >
                <InterfaceIcon name="trash" />
                {msg("Delete")}
              </Button>
            </>
          )}
        </div>
      </div>
    </Dialog>
  );
}

export function App() {
  const [floating] = useState(readFloatingView);
  if (floating) {
    return (
      <WorkspaceApp
        floating={floating}
        database={floating.database ?? legacyDatabase}
      />
    );
  }
  return <MainApp />;
}

function MainApp() {
  const [activeAccount, setActiveAccount] = useState(readActiveAccount);
  const { database, email } = activeAccount;
  const [workspaceSession, setWorkspaceSession] = useState<WorkspaceSession>();
  const accountDialog = useRef<HTMLDialogElement>(null);
  const reopenAccount = useRef(false);
  const selectAccount = useCallback((next: ActiveAccount) => {
    reopenAccount.current = Boolean(accountDialog.current?.open);
    rememberActiveAccount(next);
    setActiveAccount(next);
  }, []);
  const sync = useSyncSettings({
    activeEmail: email,
    onAccount: selectAccount,
    onWorkspaceSession: setWorkspaceSession,
  });
  useLayoutEffect(() => {
    if (reopenAccount.current) accountDialog.current?.showModal();
    reopenAccount.current = false;
  }, [database]);
  return (
    <WorkspaceApp
      key={database}
      database={database}
      accountDialog={accountDialog}
      workspaceSession={workspaceSession}
      sync={sync}
    />
  );
}

function WorkspaceApp({
  floating,
  database,
  accountDialog,
  workspaceSession,
  sync,
}: {
  floating?: ReturnType<typeof readFloatingView>;
  database: string;
  accountDialog?: RefObject<HTMLDialogElement | null>;
  workspaceSession?: WorkspaceSession;
  sync?: ReturnType<typeof useSyncSettings>;
}) {
  const personalRepositories = useMemo(
    () => personalRepositoriesFor(database),
    [database],
  );
  const sharedWorkspaces = useSharedWorkspaces(workspaceSession);
  const [selectedSpaceId, setSelectedSpaceId] = useState<string>();
  const space = sharedWorkspaces.spaces.find(
    ({ id }) => id === selectedSpaceId,
  );
  const repositories = space?.repositories ?? personalRepositories;
  const allSpaces = selectedSpaceId === allSpacesId;
  const [captureSpaceId, setCaptureSpaceId] = useState("personal");
  const [movingId, setMovingId] = useState<Id>();
  const transferDestinations = useMemo<TransferDestination[]>(
    () => [
      {
        id: "personal",
        name: msg("Personal"),
        repositories: personalRepositories,
      },
      ...sharedWorkspaces.spaces.map(({ id, name, repositories }) => ({
        id,
        name,
        repositories,
        shared: true,
      })),
    ],
    [personalRepositories, sharedWorkspaces.spaces],
  );
  const personalMoveSpace = useMemo<MoveSpace | undefined>(
    () =>
      workspaceSession && sync?.activeEngine
        ? {
            id: "personal",
            name: msg("Personal"),
            repositories: personalRepositories,
            engine: sync.activeEngine,
            key: workspaceSession.key,
          }
        : undefined,
    [workspaceSession, sync?.activeEngine, personalRepositories],
  );
  const moveSpaces: MoveSpace[] = personalMoveSpace
    ? [personalMoveSpace, ...sharedWorkspaces.spaces]
    : [];
  const transferSource =
    transferDestinations.find(({ id }) => id === space?.id) ??
    transferDestinations[0];
  const preferences = useWorkspacePreferences();
  const viewPreferences = useViewPreferences();
  const { workspaceView, preserveWorkspaceRoute } = viewPreferences;
  const bindings = preferences.keyboardShortcuts
    ? preferences.bindings
    : undefined;
  const compactNavigation = useCompactNavigation();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const navigation = useRef<HTMLDialogElement>(null);
  const workspacePicker = useRef<WorkspacePickerHandle>(null);
  const settingsDialog = useRef<HTMLDialogElement>(null);
  const [settings, setSettings] = useState<SettingsSection>("general");
  const cloud = useCloudUsage(workspaceSession);
  function openCloud() {
    navigation.current?.close();
    setSettings("cloud");
    settingsDialog.current?.showModal();
  }
  const [openingView, setOpeningView] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [darkMode, setDarkMode] = useState(readDarkMode);
  const [section, setSection] = useState<WorkspaceRoute["section"]>(
    floating && floating.kind !== "task"
      ? floating.kind
      : floating
        ? "tasks"
        : "home",
  );

  const [eventAction, setEventAction] = useState<
    (EventDialogAction | { createdId: Id }) & { spaceId?: Id }
  >();
  const showRoutines = section === "routines";
  const showEvents = section === "events";
  const [tasksOpen, setTasksOpen] = useState(true);
  const [deletion, setDeletion] = useState<
    | { item: Item }
    | { ids: Id[]; scope: "marked" | "all" }
    | { ids: Id[]; scope: "done"; recurring: boolean }
  >();
  const [marked, setMarked] = useState<Set<Id>>(new Set());
  const [batchOpen, setBatchOpen] = useState(false);
  const [projectDeletion, setProjectDeletion] = useState<Project>();
  const [renameId, setRenameId] = useState<Id>();
  const [tagTarget, setTagTarget] = useState<QuickTagTarget>();
  const calendarPosition = useRef<CalendarPosition>(undefined);
  const [personalSnapshot, setPersonalSnapshot] = useState<TaskSnapshot>();
  const [personalReadError, setPersonalReadError] = useState(false);
  const subscribed = useMemo(
    () =>
      allSpaces ? transferDestinations.slice(1) : space ? [transferSource] : [],
    [allSpaces, space, transferSource, transferDestinations],
  );
  const sharedReads = useSharedSnapshots(subscribed);
  const localSnapshot = space
    ? (sharedReads.get(repositories) ?? undefined)
    : personalSnapshot;
  const overview = useMemo(
    () =>
      allSpaces
        ? combineWorkspaces(
            transferDestinations.flatMap((d) => {
              const snapshot = d.shared
                ? sharedReads.get(d.repositories)
                : personalSnapshot;
              return snapshot ? [{ ...d, snapshot }] : [];
            }),
          )
        : undefined,
    [allSpaces, transferDestinations, sharedReads, personalSnapshot],
  );
  const snapshot = overview?.snapshot ?? localSnapshot;
  const readError =
    (!space && personalReadError) ||
    subscribed.some((d) => sharedReads.get(d.repositories) === null);
  const activeData = localSnapshot && {
    ...transferSource,
    snapshot: localSnapshot,
  };
  const captureSpace = overview
    ? overview.spaces.find((s) => s.id === captureSpaceId)
    : activeData;
  function taskSource(id?: Id): TaskSource | undefined {
    if (!id) return;
    if (overview) return overview.tasks.get(id);
    const item = localSnapshot?.items.find((t) => t.id === id);
    return item && activeData && { item, space: activeData };
  }
  function requireTask(id: Id) {
    const source = taskSource(id);
    if (!source) throw new Error(msg("This task is no longer available."));
    return source;
  }
  function sourceTags(space: WorkspaceData) {
    return { tags: space.snapshot.tags, store: space.repositories.board };
  }
  const [notice, updateNotice] = useState<{ message: string }>();
  const dismissNotice = useCallback(() => updateNotice(undefined), []);
  function setNotice(message: string) {
    updateNotice(
      message && viewPreferences.showConfirmations ? { message } : undefined,
    );
  }
  const [error, setError] = useState("");
  const floatingTasks = floating?.kind !== "task" ? floating : undefined;
  const [inbox, setInbox] = useState<Inbox>(floatingTasks?.inbox ?? "all");
  const [projectId, setProjectId] = useState<Id | undefined>(
    floatingTasks?.projectId,
  );
  const layout: Layout =
    section === "board" || section === "calendar" ? section : "list";
  const showTasks =
    section === "tasks" || section === "board" || section === "calendar";
  const [selectedId, setSelectedId] = useState<Id | undefined>(
    floating?.kind === "task" ? floating.id : undefined,
  );
  const [taskMode, setTaskMode] = useState<TaskMode>(
    floating?.kind === "task" && floating.edit
      ? floating.created
        ? "created"
        : "edit"
      : "preview",
  );
  const [now, setNow] = useState(Date.now);
  const [input, setInput] = useState("");
  const [projectCreationOpen, setProjectCreationOpen] = useState(false);
  const [projectOrderingOpen, setProjectOrderingOpen] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [floatingCaptureOpen, setFloatingCaptureOpen] = useState(false);
  const [taskSearch, setTaskSearch] = useState(floatingTasks?.search ?? "");
  const [statusFilter, setStatusFilter] = useState<Status | undefined>(
    floatingTasks?.status,
  );
  const [tagFilter, setTagFilter] = useState<Id[]>(floatingTasks?.tags ?? []);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const tagProps = { tags: snapshot?.tags ?? [], store: repositories.board };
  const filterTags = overview
    ? overview.spaces.flatMap((s) =>
        s.snapshot.tags.map((t) => ({
          ...t,
          id: viewId(s, t.id),
          name: t.name + " · " + s.name,
        })),
      )
    : tagProps.tags;
  const activeTags = tagFilter.filter((id) =>
    tagProps.tags.some((tag) => tag.id === id),
  );
  const [query, setQuery] = useState("");
  const [reminderAlert, setReminderAlert] = useState<Id>();
  const [eventReminderToOpen, setEventReminderToOpen] = useState<Id>();
  const scheduledEvents = personalSnapshot?.events;
  const capture = useRef<HTMLInputElement>(null);
  const palette = useRef<HTMLDialogElement>(null);

  const changeWorkspace = useCallback(
    (id?: string, mode: WorkspaceNavigationMode = "default") => {
      const next = workspaceDestination(
        { section, inbox, layout, projectId },
        { workspaceView, preserveWorkspaceRoute },
        mode,
      );
      navigation.current?.close();
      setSelectedSpaceId(id);
      setCaptureSpaceId("personal");
      setMovingId(undefined);
      setProjectId(undefined);
      setInbox(next.inbox);
      setSection(next.section);
      setSelectedId(undefined);
      setEventAction(undefined);
      setDeletion(undefined);
      setMarked(new Set());
      setProjectDeletion(undefined);
      setRenameId(undefined);
      setTagTarget(undefined);
      setTaskSearch("");
      setStatusFilter(undefined);
      setTagFilter([]);
      setFiltersOpen(false);
      setInput("");
      setProjectCreationOpen(false);
      setProjectOrderingOpen(false);
      setError("");
      dismissNotice();
    },
    [
      workspaceView,
      preserveWorkspaceRoute,
      section,
      inbox,
      layout,
      projectId,
      dismissNotice,
    ],
  );

  useEffect(
    () =>
      personalRepositories.subscribe(setPersonalSnapshot, () =>
        setPersonalReadError(true),
      ),
    [personalRepositories],
  );

  useEffect(() => {
    if (
      selectedSpaceId &&
      !space &&
      (!allSpaces || transferDestinations.length === 1)
    ) {
      changeWorkspace();
    }
  }, [
    selectedSpaceId,
    space,
    allSpaces,
    transferDestinations,
    changeWorkspace,
  ]);

  useEffect(() => {
    function syncTheme(event: StorageEvent) {
      if (event.key !== themeStorageKey && event.key !== null) return;
      const dark = readDarkMode();
      applyTheme(dark);
      setDarkMode(dark);
    }
    window.addEventListener("storage", syncTheme);
    return () => window.removeEventListener("storage", syncTheme);
  }, []);

  function changeTheme(dark: boolean) {
    localStorage.setItem(themeStorageKey, dark ? "dark" : "light");
    applyTheme(dark);
    setDarkMode(dark);
  }

  useEffect(() => {
    if (!floating)
      return watchReminders(
        setReminderAlert,
        (id) => {
          if (selectedSpaceId) changeWorkspace();
          if (isEventReminderId(id)) {
            setEventReminderToOpen(id);
            return;
          }
          setSection("tasks");
          setTaskMode("preview");
          setSelectedId(id);
        },
        database,
      );
  }, [floating, selectedSpaceId, changeWorkspace, database]);
  useEffect(() => {
    if (floating || !scheduledEvents) return;
    const events = scheduledEvents;
    const refresh = () => {
      void reconcileEventReminders(events, calendarZone, database).catch(
        (error: unknown) =>
          console.error(msg("Could not update event reminders."), error),
      );
    };
    refresh();
    const timer = window.setInterval(refresh, 15 * 60_000);
    window.addEventListener("focus", refresh);
    window.addEventListener(reminderPermissionEvent, refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener(reminderPermissionEvent, refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [floating, scheduledEvents, database]);
  useEffect(() => {
    if (!eventReminderToOpen || !scheduledEvents) return;
    setSection("events");
    setProjectId(undefined);
    setSelectedId(undefined);
    setEventAction(
      eventOccurrenceForReminder(scheduledEvents, eventReminderToOpen),
    );
    setEventReminderToOpen(undefined);
  }, [eventReminderToOpen, scheduledEvents]);
  useEffect(() => {
    if (floating?.kind === "task") return;
    const refreshClock = () => setNow(Date.now());
    const clock = window.setInterval(refreshClock, 15_000);
    document.addEventListener("visibilitychange", refreshClock);
    return () => {
      window.clearInterval(clock);
      document.removeEventListener("visibilitychange", refreshClock);
    };
  }, [floating]);
  function openPalette() {
    if (!document.querySelector("dialog[open]")) {
      setQuery("");
      palette.current?.showModal();
    }
  }

  useEffect(() => {
    if (floating) return;
    function shortcut(event: KeyboardEvent) {
      if (event.defaultPrevented) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        openPalette();
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [floating]);

  function navigate(nextInbox: Inbox, nextProject?: Id) {
    navigation.current?.close();
    setSection("tasks");
    if (!nextProject && nextInbox !== "today") setTasksOpen(true);
    setInbox(nextInbox);
    setTaskSearch("");
    setStatusFilter(undefined);
    setTagFilter([]);
    setProjectId(nextProject);
    setSelectedId(undefined);
  }

  function openSection(next: WorkspaceRoute["section"], nextProject?: Id) {
    navigation.current?.close();
    setSection(next);
    setProjectId(nextProject);
    setInbox("all");
    setSelectedId(undefined);
    setEventAction(undefined);
    setTaskSearch("");
    setStatusFilter(undefined);
    setTagFilter([]);
  }

  function openRoutines() {
    navigation.current?.close();
    setSection("routines");
    setProjectId(undefined);
    setSelectedId(undefined);
  }

  function openEvents() {
    navigation.current?.close();
    setSection("events");
    setProjectId(undefined);
    setSelectedId(undefined);
  }

  function openHome() {
    navigation.current?.close();
    setSection("home");
    setProjectId(undefined);
    setSelectedId(undefined);
    setTaskSearch("");
    setStatusFilter(undefined);
  }

  async function openTask(id: Id, edit = false, created?: { title: string }) {
    setNotice("");
    setError("");
    if (
      !selectedSpaceId &&
      desktopWindow &&
      viewPreferences.tasksInWindows &&
      floating?.kind !== "task"
    ) {
      try {
        await openFloatingView(
          {
            kind: "task",
            id,
            edit,
            database,
            created: Boolean(created),
          },
          created?.title ??
            snapshot?.items.find((item) => item.id === id)?.title,
        );
        return;
      } catch {
        setError(msg("Could not open the task in a separate window."));
      }
    }
    setTaskMode(created ? "created" : edit ? "edit" : "preview");
    setSelectedId(id);
  }

  async function confirmDeletion(target: NonNullable<typeof deletion>) {
    const ids = "item" in target ? [target.item.id] : target.ids;
    const groups = new Map<TaskRepositories, Id[]>();
    if (!overview) groups.set(repositories, ids);
    else {
      for (const id of ids) {
        const source = overview.tasks.get(id);
        if (!source) continue;
        const store = source.space.repositories;
        const group = groups.get(store) ?? [];
        group.push(source.item.id);
        groups.set(store, group);
      }
    }
    setError("");
    let remindersCancelled = true;
    const onlyDone = "scope" in target && target.scope === "done";
    const deletedIds = new Set(onlyDone ? [] : ids);
    const results = await Promise.allSettled(
      [...groups].map(async ([store, keys]) => {
        const deleted = await store.items.removeMany(
          keys,
          onlyDone ? "done" : undefined,
        );
        if (onlyDone) {
          for (const id of deleted) deletedIds.add(id);
        }
        if (store !== personalRepositories) return;
        try {
          await cancelReminders(onlyDone ? deleted : keys, database);
        } catch {
          remindersCancelled = false;
          setError(
            msg(
              "Deletion complete, but some reminders could not be canceled on this device.",
            ),
          );
        }
      }),
    );
    if (results.some((result) => result.status === "rejected"))
      throw new Error(
        msg(
          "Could not delete all tasks. Check the remaining tasks before trying again.",
        ),
      );
    setNotice(
      onlyDone
        ? msg("Completed tasks deleted: {0}.", deletedIds.size)
        : "item" in target
          ? msg("Task deleted.")
          : msg("Tasks deleted."),
    );
    setSelectedId((id) => (id && deletedIds.has(id) ? undefined : id));
    setMarked(
      (current) => new Set([...current].filter((id) => !deletedIds.has(id))),
    );
    setDeletion(undefined);
    if (remindersCancelled && floating?.kind === "task")
      void closeFloatingTask();
  }

  async function closeFloatingTask() {
    try {
      await desktopWindow?.close();
    } catch {
      setError(msg("Could not close the window."));
    }
  }

  async function floatTask(item: Item, fromDetail = false) {
    const opened = await write(
      () =>
        openFloatingView(
          { kind: "task", id: item.id, edit: false, database },
          item.title,
        ),
      "",
    );
    if (opened && fromDetail) {
      setSelectedId((id) => (id === item.id ? undefined : id));
    }
  }

  async function write(
    operation: () => Promise<unknown>,
    success: string,
  ): Promise<boolean> {
    setError("");
    setNotice("");
    try {
      await operation();
      setNotice(success);
      return true;
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : msg("Could not save changes."),
      );
      return false;
    }
  }

  async function createTask(text: string, columnId?: Id) {
    if (!captureSpace) throw new Error(msg("Choose a workspace for the task."));
    const task = parseCapture(
      text,
      viewPreferences.detectDates,
      new Date(),
      locale,
    );
    const tagIds = overview
      ? captureSpace.snapshot.tags
          .filter((t) => activeTags.includes(viewId(captureSpace, t.id)))
          .map((t) => t.id)
      : activeTags;
    const id = await captureSpace.repositories.items.create({
      ...task,
      columnId,
      projectId,
      tagIds,
    });
    const createdForToday =
      isToday &&
      task.start &&
      new Date(task.start).toDateString() === today.toDateString();
    if (!floatingTasks && !columnId && !createdForToday) setInbox("all");
    if (viewPreferences.editAfterCreate) {
      // A modal restores its opener on close. Leave the next key for shortcuts.
      capture.current?.blur();
      await openTask(overview ? viewId(captureSpace, id) : id, true, {
        title: task.title,
      });
    }
  }

  async function captureTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (capturing || !input.trim()) return;
    setCapturing(true);
    const created = await write(() => createTask(input), msg("Task created."));
    if (created) {
      setInput("");
    }
    setCapturing(false);
    if (created && !viewPreferences.editAfterCreate)
      requestAnimationFrame(() => capture.current?.focus());
  }

  function toggleMark(id: Id) {
    setMarked((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function duplicateTask(id: Id) {
    await write(async () => {
      const source = requireTask(id);
      const copy = await source.space.repositories.items.duplicate(
        source.item.id,
      );
      if (floating?.kind === "task") {
        await openFloatingView({
          kind: "task",
          id: copy,
          edit: true,
          database,
        });
      } else await openTask(overview ? viewId(source.space, copy) : copy, true);
    }, msg("Task duplicated."));
  }

  function openProjectCreation() {
    navigation.current?.close();
    setProjectCreationOpen(true);
  }

  async function createProject(
    name: string,
    color: string,
    appearance: Appearance,
    spaceId?: string,
  ) {
    const target = overview?.spaces.find((s) => s.id === spaceId);
    if (overview && !target)
      throw new Error(msg("Choose a workspace for the project."));
    const id = await (target?.repositories ?? repositories).projects.create(
      name,
      color,
      appearance,
    );
    if (target) changeWorkspace(target.shared ? target.id : undefined);
    navigate("all", id);
    setNotice(msg("Project created."));
  }

  function move(id: Id, status: Status) {
    return write(() => {
      const source = requireTask(id);
      return source.space.repositories.items.move(source.item.id, status);
    }, msg("Status updated."));
  }

  const accountKey = database === legacyDatabase ? "personal" : database;
  const boardKey = JSON.stringify([
    database,
    selectedSpaceId ?? accountKey,
    projectId,
  ]);
  const visibleSpaces = overview?.spaces ?? (activeData ? [activeData] : []);
  const groups = projectGroups(visibleSpaces, accountKey, viewPreferences);
  const projects = overview
    ? orderById(
        overview.snapshot.projects,
        groups.flatMap(({ space, projects }) =>
          projects.map(({ id }) => viewId(space, id)),
        ),
      )
    : (groups[0]?.projects ?? []);
  const hiddenSpaces = viewPreferences.hiddenSidebarSpaces[accountKey] ?? [];
  const collapsedSpaces =
    viewPreferences.collapsedSidebarSpaces[accountKey] ?? [];
  const scopedEvents =
    (projectId
      ? snapshot?.events.filter((event) => event.projectId === projectId)
      : snapshot?.events) ?? [];
  const selected = taskSource(selectedId);
  const moving = taskSource(movingId);
  const canMove = transferDestinations.length > 1;
  function openProject(id: Id) {
    const source = overview?.projects.get(id);
    const next = section === "home" ? "tasks" : section;
    if (source)
      changeWorkspace(source.space.shared ? source.space.id : undefined);
    openSection(next, source?.project.id ?? id);
  }
  const eventAlert = Boolean(reminderAlert && isEventReminderId(reminderAlert));
  const reminderTitle = eventAlert
    ? eventOccurrenceForReminder(scheduledEvents ?? [], reminderAlert!)?.event
        .title
    : personalSnapshot?.items.find((item) => item.id === reminderAlert)?.title;
  const today = new Date(now);
  const season = viewPreferences.christmasDecorations
    ? christmasSeason(today)
    : undefined;
  const christmas = season !== undefined;
  const dayStart = new Date(now).setHours(0, 0, 0, 0);
  const todayItems = useMemo(
    () => tasksForDay(snapshot?.items ?? [], new Date(dayStart)),
    [snapshot, dayStart],
  );
  const doneToday = todayItems.filter((item) => item.status === "done").length;
  const activeInbox = inbox;
  const isToday = section === "tasks" && !projectId && activeInbox === "today";
  const visible = sortTasks(
    (isToday ? todayItems : snapshot?.items)?.filter(
      (item) =>
        (!projectId || item.projectId === projectId) &&
        (!statusFilter || item.status === statusFilter) &&
        activeTags.every((id) => item.tagIds.includes(id)) &&
        item.title
          .toLocaleLowerCase(locale)
          .includes(taskSearch.trim().toLocaleLowerCase(locale)) &&
        (isToday || matchesTaskInbox(item, activeInbox, today)),
    ) ?? [],
    viewPreferences.taskSort,
    viewPreferences.taskSortDescending,
  );
  const markedItems =
    snapshot?.items.filter((item) => marked.has(item.id)) ?? [];
  const markedIds = markedItems.map((item) => item.id);
  const markedSources = markedIds
    .map((id) => taskSource(id))
    .filter((source): source is TaskSource => Boolean(source));
  const markedSpaces = overview
    ? [...new Set(markedSources.map((source) => source.space))]
    : activeData
      ? [activeData]
      : [];
  const batchMixedSpaces = Boolean(overview && markedSpaces.length > 1);
  const batchProjects = batchMixedSpaces
    ? []
    : (markedSpaces[0]?.snapshot.projects ?? []);
  const batchTags = batchMixedSpaces
    ? []
    : (markedSpaces[0]?.snapshot.tags ?? []);

  async function applyBatchUpdate(
    apply: (source: TaskSource) => Promise<boolean>,
    describeSuccess: (updated: number, skipped: number) => string,
  ) {
    setError("");
    const results = await Promise.allSettled(
      markedSources.map((source) => apply(source)),
    );
    const failed = results.filter((result) => result.status === "rejected");
    const updated = results.filter(
      (result) => result.status === "fulfilled" && result.value,
    ).length;
    const skipped = results.length - failed.length - updated;
    if (failed.length) {
      throw new Error(
        msg(
          "Could not update {0} of {1} tasks. Check the remaining tasks before trying again.",
          failed.length,
          results.length,
        ),
      );
    }
    setNotice(describeSuccess(updated, skipped));
  }

  async function batchAssignProject(nextProjectId: Id | undefined) {
    await applyBatchUpdate(
      async (source) => {
        if (source.item.projectId === nextProjectId) return false;
        await source.space.repositories.items.update(source.item.id, {
          projectId: nextProjectId,
        });
        return true;
      },
      (updated, skipped) =>
        updated === 0
          ? msg("Selected tasks already had that project.")
          : msg(
              "{0} for {1} {2}{3}.",
              nextProjectId ? msg("Project assigned") : msg("Project removed"),
              updated,
              updated === 1 ? msg("task") : msg("tasks"),
              skipped ? msg(" ({0} unchanged)", skipped) : "",
            ),
    );
  }

  async function batchMoveDate(change: BatchDateChange) {
    await applyBatchUpdate(
      async (source) => {
        const changes = buildBatchDateChanges(source.item, change);
        if (!changes) return false;
        await source.space.repositories.items.update(source.item.id, changes);
        return true;
      },
      (updated, skipped) =>
        updated === 0
          ? msg("No selected task had a date to update.")
          : msg(
              "{0} for {1} {2}{3}.",
              change.mode === "clear"
                ? msg("Date removed")
                : msg("Date updated"),
              updated,
              updated === 1 ? msg("task") : msg("tasks"),
              skipped ? msg(" (skipped without a date: {0})", skipped) : "",
            ),
    );
  }

  async function batchChangeStatus(nextStatus: Status) {
    await applyBatchUpdate(
      async (source) => {
        if (source.item.status === nextStatus) return false;
        await source.space.repositories.items.move(source.item.id, nextStatus);
        return true;
      },
      (updated, skipped) =>
        updated === 0
          ? msg("Selected tasks were already “{0}”.", statusLabels[nextStatus])
          : msg(
              "Status changed to “{0}” for {1} {2}{3}.",
              statusLabels[nextStatus],
              updated,
              updated === 1 ? msg("task") : msg("tasks"),
              skipped ? msg(" ({0} unchanged)", skipped) : "",
            ),
    );
  }

  async function batchChangeTags(action: "add" | "remove", tagIds: Id[]) {
    await applyBatchUpdate(
      async (source) => {
        const nextTags = buildBatchTagChanges(source.item, action, tagIds);
        if (!nextTags) return false;
        await source.space.repositories.items.update(source.item.id, {
          tagIds: nextTags,
        });
        return true;
      },
      (updated, skipped) =>
        updated === 0
          ? msg("Selected tasks needed no label changes.")
          : msg(
              "Labels {0} for {1} {2}{3}.",
              action === "add" ? msg("added") : msg("removed"),
              updated,
              updated === 1 ? msg("task") : msg("tasks"),
              skipped ? msg(" ({0} unchanged)", skipped) : "",
            ),
    );
  }
  const swipeEnabled = preferences.mobile && preferences.swipeToDelete;
  const swipeHandlers = useTaskSwipe(swipeEnabled, (id) => {
    const item = visible.find((item) => item.id === id);
    if (item) setDeletion({ item });
  });
  function focusCapture() {
    if (floating?.kind === "task") return;
    if (section === "home") navigate("all");
    else if (selectedId) setSelectedId(undefined);
    if (floatingTasks) setFloatingCaptureOpen(true);
    if (selectedId || floatingTasks)
      requestAnimationFrame(() => capture.current?.focus());
    else capture.current?.focus();
    return true;
  }

  function taskShortcut(
    action: ShortcutAction,
    item: Item,
    anchor: HTMLElement,
  ) {
    if (action === "tag") {
      setTagTarget({ id: item.id, anchor: anchor.getBoundingClientRect() });
    } else if (action === "mark") {
      if (layout !== "list" || floating?.kind === "task") return;
      toggleMark(item.id);
    } else if (action === "edit") void openTask(item.id, true);
    else if (action === "rename") setRenameId(item.id);
    else if (action === "delete") setDeletion({ item });
    else if (action === "duplicate") void duplicateTask(item.id);
    else if (action === "create") return focusCapture();
    else return;
    return true;
  }

  useWorkspaceShortcuts(
    bindings,
    (action) => {
      if (action === "sidebar") {
        if (floating) return;
        if (compactNavigation) {
          if (navigation.current?.open) navigation.current.close();
          else navigation.current?.showModal();
        } else setSidebarCollapsed((collapsed) => !collapsed);
        return true;
      }
      if (navigation.current?.open) return;
      if (!snapshot || floating?.kind === "task" || !showTasks) return;
      if (action === "create") return focusCapture();
      const hovered = shortcutTarget("task");
      const item = visible.find(
        (item) => item.id === hovered?.dataset.taskShortcut,
      );
      if (item && hovered) return taskShortcut(action, item, hovered);
    },
    navigation,
  );
  const projectById = new Map(projects.map((project) => [project.id, project]));
  const activeProject = projectId ? projectById.get(projectId) : undefined;
  const heading =
    section === "home"
      ? msg("Home")
      : (activeProject?.name ??
        (showEvents
          ? msg("Events")
          : showRoutines
            ? msg("Routines")
            : section === "board"
              ? msg("Board")
              : section === "calendar"
                ? msg("Calendar")
                : inboxes.find(({ id }) => id === activeInbox)?.label));
  const openCount = visible.filter((item) => item.status !== "done").length;
  const allCommands: { label: string; run: () => void; disabled?: boolean }[] =
    [
      {
        label: msg("Capture task"),
        run: () => {
          setSection("tasks");
          requestAnimationFrame(() => capture.current?.focus());
        },
      },
      {
        label: msg("Toggle light and dark mode"),
        run: () => changeTheme(!darkMode),
      },
      ...layouts.map(({ id, label }) => ({
        label: msg("Open {0}", label.toLocaleLowerCase(locale)),
        run: () => {
          openSection(id === "list" ? "tasks" : id, projectId);
        },
      })),
      ...inboxes.map(({ id, label }) => ({
        label: msg("Go to {0}", label),
        run: () => navigate(id),
      })),
      { label: msg("Back to home"), run: openHome },
      { label: msg("Go to Routines"), run: openRoutines },
      { label: msg("Go to Events"), run: openEvents },
      ...projects.map(({ id, name }) => ({
        label: msg(
          "Open project {0}{1}",
          name,
          overview ? " · " + overview.projects.get(id)?.space.name : "",
        ),
        run: () => openProject(id),
      })),
      {
        label: msg("Bulk task cleanup (regex)"),
        run: () => setBatchOpen(true),
        disabled: !snapshot,
      },
      {
        label: msg("Delete selected tasks"),
        run: () => setDeletion({ ids: markedIds, scope: "marked" }),
        disabled: !markedIds.length,
      },
      {
        label: msg("Delete completed tasks"),
        disabled:
          allSpaces || !snapshot?.items.some((item) => item.status === "done"),
        run: () => {
          if (!snapshot || allSpaces) return;
          const completed = snapshot.items.filter(
            (item) => item.status === "done",
          );
          setDeletion({
            scope: "done",
            ids: completed.map((item) => item.id),
            recurring: completed.some((item) => Boolean(item.recurrence)),
          });
        },
      },
      {
        label: msg("Delete all tasks"),
        run: () => {
          if (!snapshot || overview) return;
          if (snapshot.items.length) {
            setDeletion({
              ids: snapshot.items.map(({ id }) => id),
              scope: "all",
            });
          } else {
            setError("");
            setNotice(msg("No tasks to delete."));
          }
        },
        disabled: !snapshot || allSpaces,
      },
    ];
  const commands = allCommands.filter(({ label }) =>
    label
      .toLocaleLowerCase(locale)
      .includes(query.trim().toLocaleLowerCase(locale)),
  );

  const confirmation = notice && viewPreferences.showConfirmations && (
    <Confirmation notice={notice} close={dismissNotice} />
  );
  const feedback = error && (
    <p role="alert" className="mb-3 text-sm text-danger">
      {error}
    </p>
  );

  async function floatLayout() {
    if (openingView || (layout !== "board" && layout !== "calendar")) return;
    setOpeningView(true);
    try {
      await write(
        () =>
          openFloatingView({
            kind: layout,
            database,
            inbox: activeInbox,
            projectId,
            status: statusFilter,
            tags: activeTags,
            search: taskSearch,
            position:
              layout === "calendar" ? calendarPosition.current : undefined,
          }),
        "",
      );
    } finally {
      setOpeningView(false);
    }
  }

  const taskDetail = selected && selectedId && (
    <TaskDetail
      key={selectedId}
      item={selected.item}
      hideTags={viewPreferences.hideTaskTags}
      workspaceName={overview && selected.space.name}
      toggleDone={() =>
        move(selectedId, selected.item.status === "done" ? "todo" : "done")
      }
      moveWorkspace={canMove ? () => setMovingId(selectedId) : undefined}
      tagProps={sourceTags(selected.space)}
      documents={selected.space.repositories.documents}
      autoSaveNotes={viewPreferences.autoSaveNotes}
      shared={Boolean(selected.space.shared)}
      database={database}
      projects={overview ? selected.space.snapshot.projects : projects}
      initialMode={taskMode}
      bindings={bindings}
      onShortcut={(action, anchor) =>
        taskShortcut(action, { ...selected.item, id: selectedId }, anchor)
      }
      feedback={
        <>
          {feedback}
          {confirmation}
        </>
      }
      save={(changes, documentUpdate) =>
        write(
          () =>
            selected.space.repositories.items.update(
              selected.item.id,
              changes,
              documentUpdate,
            ),
          msg("Task saved."),
        )
      }
      remove={() => setDeletion({ item: { ...selected.item, id: selectedId } })}
      close={() => {
        if (floating?.kind === "task") void closeFloatingTask();
        else setSelectedId(undefined);
      }}
      floating={floating?.kind === "task"}
      float={
        !selectedSpaceId && desktopWindow && floating?.kind !== "task"
          ? () => void floatTask(selected.item, true)
          : undefined
      }
    />
  );

  const deleteLabel =
    !deletion || "item" in deletion
      ? msg("Delete task")
      : {
          marked: msg("Delete selected tasks"),
          done: msg("Delete completed tasks"),
          all: msg("Delete all tasks"),
        }[deletion.scope];
  const deleteConfirmation = deletion && (
    <DeleteConfirmation
      title={msg("{0}?", deleteLabel)}
      confirmLabel={deleteLabel}
      onCancel={() => setDeletion(undefined)}
      onConfirm={() => confirmDeletion(deletion)}
    >
      {"item" in deletion
        ? msg("“{0}” will be deleted.", deletion.item.title)
        : deletion.scope === "done"
          ? msg(
              "{0} from “{1}”. Includes all projects and tasks hidden by filters.{2}",
              deletion.ids.length === 1
                ? msg("1 completed task will be deleted")
                : msg(
                    "{0} completed tasks will be deleted",
                    deletion.ids.length,
                  ),
              transferSource.name,
              deletion.recurring
                ? msg(
                    " Recurring tasks will be deleted along with all occurrences.",
                  )
                : "",
            )
          : msg(
              "This will delete {0} tasks {1}.",
              deletion.ids.length,
              deletion.scope === "marked"
                ? msg("from the selection, including those hidden by filters")
                : msg("across the entire workspace, including other projects"),
            )}{" "}
      {msg("This change will sync to your other devices.")}
    </DeleteConfirmation>
  );
  const tagItem = taskSource(tagTarget?.id);
  const quickTags = tagItem && tagTarget && (
    <QuickTags
      key={"tags-" + tagTarget.id}
      item={tagItem.item}
      anchor={tagTarget.anchor}
      {...sourceTags(tagItem.space)}
      save={(tagIds) =>
        tagItem.space.repositories.items.update(tagItem.item.id, { tagIds })
      }
      close={() => setTagTarget(undefined)}
    />
  );
  const renameItem = taskSource(renameId);
  const renameDialog = renameItem && (
    <RenameDialog
      key={"rename-" + renameId}
      title={msg("Rename task")}
      name={renameItem.item.title}
      close={() => setRenameId(undefined)}
      save={async (title) => {
        await renameItem.space.repositories.items.update(renameItem.item.id, {
          title,
        });
        setError("");
        setNotice(msg("Task renamed."));
      }}
    />
  );

  const quickCapture = (
    <form className="quick-add" onSubmit={captureTask}>
      {overview ? (
        <select
          aria-label={msg("Create task in")}
          className="max-w-[35%] rounded-md bg-tint p-1 text-xs text-accent-ink"
          value={captureSpace?.id ?? ""}
          disabled={capturing}
          onChange={(e) => setCaptureSpaceId(e.target.value)}
        >
          {!captureSpace && <option value="">{msg("Choose workspace")}</option>}
          {overview.spaces.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
      ) : (
        <InterfaceIcon name="plus" className="size-5 shrink-0" />
      )}
      <input
        ref={capture}
        className="min-w-0 flex-1 text-sm text-foreground outline-none placeholder:text-muted"
        value={input}
        onChange={(event) => setInput(event.target.value)}
        placeholder={
          viewPreferences.detectDates
            ? msg("Example: Meet Ana tomorrow at 10:00")
            : msg("Add a quick task")
        }
        aria-label={msg("Quick capture")}
        required
      />
      <Button
        className="h-8 px-2.5 text-xs"
        type="submit"
        disabled={!captureSpace || capturing}
      >
        {msg("Add")}
      </Button>
    </form>
  );

  const viewLoading = readError ? (
    <p role="alert" className="text-sm text-danger">
      {msg("Could not read saved tasks.")}
    </p>
  ) : (
    (!snapshot ||
      (overview && overview.spaces.length < transferDestinations.length)) && (
      <p className="text-sm text-muted">{msg("Loading tasks…")}</p>
    )
  );

  function openOccurrence(
    occurrence: EventOccurrence,
    intent?: EventShortcutAction,
  ) {
    if (!overview) return setEventAction({ ...occurrence, intent });
    const origin = overview.events.get(occurrence.segment.id);
    if (!origin) return;
    const { event, space } = origin;
    setEventAction({
      ...occurrence,
      spaceId: space.id,
      intent,
      segment: event,
      event: { ...occurrence.event, id: event.id, projectId: event.projectId },
    });
  }
  const boardOrCalendar = snapshot && (
    <>
      {layout === "board" && (
        <Board
          key={boardKey}
          preferenceKey={boardKey}
          quickCapture={!floatingTasks ? quickCapture : undefined}
          items={visible}
          snapshot={snapshot}
          projectId={projectId}
          projects={projectById}
          now={now}
          open={openTask}
          repositories={repositories}
          overview={overview}
          captureSpaceName={overview && captureSpace?.name}
          hideTags={viewPreferences.hideTaskTags}
          moveWorkspace={canMove ? setMovingId : undefined}
          create={createTask}
          manual={viewPreferences.taskSort === "manual"}
          write={write}
          duplicate={duplicateTask}
          remove={(item) => setDeletion({ item })}
          expanded={expanded}
        />
      )}
      {layout === "calendar" && (
        <CalendarView
          overview={
            viewPreferences.hideCalendarWorkspaceNames ? undefined : overview
          }
          items={visible}
          tags={viewPreferences.hideTaskTags ? [] : tagProps.tags}
          events={scopedEvents}
          projects={projectById}
          open={openTask}
          openEvent={openOccurrence}
          bindings={bindings}
          rescheduleOccurrence={(occurrence, timing) =>
            write(() => {
              const origin = overview?.events.get(occurrence.event.id);
              if (overview && !origin)
                throw new Error(msg("This event is no longer available."));
              return (
                origin?.space.repositories ?? repositories
              ).events.updateOccurrence(
                origin?.event.id ?? occurrence.event.id,
                occurrence.originalStart,
                { timing },
              );
            }, msg("Only this occurrence was moved."))
          }
          reschedule={(id, changes) =>
            write(() => {
              const origin = requireTask(id);
              return origin.space.repositories.items.update(
                origin.item.id,
                changes,
              );
            }, msg("Task rescheduled."))
          }
          position={floatingTasks?.position}
          expanded={expanded}
          onPositionChange={(position) => {
            calendarPosition.current = position;
          }}
        />
      )}
    </>
  );

  const eventSpace = overview
    ? overview.spaces.find((s) => s.id === eventAction?.spaceId)
    : activeData;
  const createdEvent =
    eventAction && "createdId" in eventAction
      ? eventSpace?.snapshot.events.find(
          ({ id }) => id === eventAction.createdId,
        )
      : undefined;
  const currentEventAction =
    eventAction && "createdId" in eventAction
      ? createdEvent && { created: createdEvent }
      : eventAction;
  const eventDialog = currentEventAction && eventSpace && (
    <EventDialog
      key={createdEvent?.id}
      action={currentEventAction}
      store={eventSpace.repositories.events}
      projects={overview ? eventSpace.snapshot.projects : projects}
      projectId={projectId}
      reminders={!eventSpace.shared}
      onCreate={
        viewPreferences.editAfterCreate
          ? (createdId) => setEventAction({ createdId, spaceId: eventSpace.id })
          : undefined
      }
      close={() => setEventAction(undefined)}
    />
  );

  if (floating?.kind === "task") {
    return (
      <>
        {taskDetail ?? (
          <main className="p-5">
            {feedback}
            {confirmation}
            {viewLoading}
            {snapshot && !readError && (
              <p className="text-sm text-muted">
                {msg("This task is no longer available.")}
              </p>
            )}
          </main>
        )}
        {renameDialog}
        {quickTags}
        {deleteConfirmation}
      </>
    );
  }

  if (floatingTasks) {
    return (
      <main
        className={`flex flex-col gap-3 p-4 ${expanded ? "h-dvh" : "min-h-svh"}`}
      >
        <header className="flex shrink-0 flex-wrap items-center justify-between gap-2">
          <h1 className="min-w-0 text-lg font-semibold wrap-anywhere">
            {heading ??
              (floatingTasks.kind === "board" ? msg("Board") : msg("Calendar"))}
          </h1>
          <button
            type="button"
            className="topbar-button gap-1.5 px-2.5"
            onClick={() => setExpanded(!expanded)}
          >
            <InterfaceIcon name={expanded ? "collapse" : "expand"} />
            {expanded ? msg("Collapse view") : msg("Expand view")}
          </button>
        </header>
        {!selected && (
          <>
            {feedback}
            {confirmation}
          </>
        )}
        {floatingCaptureOpen && quickCapture}
        <div className={expanded ? "min-h-0 flex-1 overflow-auto" : undefined}>
          {viewLoading}
          {boardOrCalendar}
        </div>
        {taskDetail}
        {renameDialog}
        {quickTags}
        {deleteConfirmation}
        {eventDialog}
      </main>
    );
  }

  return (
    <div className="min-h-svh">
      <StartupDialog
        season={season}
        reduceMotion={viewPreferences.reduceChristmasMotion}
      />
      <div
        className={`app-shell${sidebarCollapsed ? " sidebar-collapsed" : ""}`}
      >
        <header
          className={`app-topbar ${desktopWindow ? "app-topbar-desktop" : ""}`}
        >
          <div className="flex min-w-0 items-center gap-2.5 md:flex-wrap md:gap-x-2 md:gap-y-0">
            {compactNavigation && (
              <button
                type="button"
                aria-label={msg("Open navigation menu")}
                aria-haspopup="dialog"
                aria-controls="mobile-navigation"
                className="topbar-button size-11 shrink-0"
                onClick={() => navigation.current?.showModal()}
              >
                <InterfaceIcon name="menu" className="size-5" />
              </button>
            )}
            <div className="flex min-w-0 items-center gap-2 text-xs text-muted">
              <WorkspacePicker
                ref={workspacePicker}
                compact
                session={workspaceSession}
                spaces={sharedWorkspaces.spaces}
                space={space}
                overview={allSpaces}
                error={sharedWorkspaces.error}
                status={space && sharedWorkspaces.statuses[space.membershipId]}
                disabled={capturing || projectCreationOpen}
                onSelect={(id) => {
                  changeWorkspace(id, "breadcrumb");
                }}
                refresh={sharedWorkspaces.refresh}
              />
              <span aria-hidden="true" className="hidden md:inline">
                /
              </span>
              <span className="hidden truncate text-sm font-semibold text-foreground md:inline md:text-xs md:break-all md:whitespace-normal">
                {heading ?? msg("Tasks")}
              </span>
            </div>
          </div>
          {(desktopWindow || christmas) && (
            <div
              aria-hidden="true"
              data-tauri-drag-region
              className={`relative flex-1 self-stretch ${desktopWindow ? "min-w-2" : "-mx-1 min-w-0"}`}
            >
              {christmas && (
                <ChristmasScene
                  reduceMotion={viewPreferences.reduceChristmasMotion}
                />
              )}
            </div>
          )}
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={openPalette}
              className="topbar-button gap-2 px-2.5"
              aria-label={msg("Commands")}
            >
              <InterfaceIcon name="terminal" />
              <span className="hidden sm:inline">{msg("Commands")}</span>
              <kbd className="shortcut-key hidden lg:inline">Ctrl+K</kbd>
            </button>
            <AppControls
              settings={settings}
              setSettings={setSettings}
              cloudPanel={
                sync && (
                  <CloudPanel
                    cloud={cloud}
                    sync={sync}
                    shared={sharedWorkspaces}
                    personal={personalRepositories}
                    preferences={viewPreferences}
                    onAccount={() => accountDialog?.current?.showModal()}
                    onSpaces={() => {
                      settingsDialog.current?.close();
                      workspacePicker.current?.open();
                    }}
                  />
                )
              }
              preferences={preferences}
              viewPreferences={viewPreferences}
              syncStatus={
                allSpaces
                  ? overviewStatus(
                      sync?.status ?? "inactive",
                      sharedWorkspaces.spaces.map(
                        (s) => sharedWorkspaces.statuses[s.membershipId],
                      ),
                      Boolean(sharedWorkspaces.error) || readError,
                    )
                  : ((space && sharedWorkspaces.statuses[space.membershipId]) ??
                    sync?.status ??
                    "inactive")
              }
              syncSettings={sync?.content}
              accountDialog={accountDialog}
              darkMode={darkMode}
              onThemeChange={changeTheme}
              dialogRef={settingsDialog}
              dataTransfer={
                <DataTransferSettings
                  key={transferSource.id}
                  source={transferSource}
                  destinations={transferDestinations}
                  snapshot={localSnapshot}
                  activeProject={projectId}
                />
              }
            />
          </div>
          {desktopWindow && <DesktopWindowControls />}
        </header>
        <WorkspaceSidebar
          christmas={christmas}
          reduceChristmasMotion={viewPreferences.reduceChristmasMotion}
          cloud={
            !viewPreferences.hideCloudUsage && (
              <CloudShortcut
                cloud={cloud}
                preferences={viewPreferences}
                configured={Boolean(sync?.projectUrl)}
                open={openCloud}
              />
            )
          }
          compact={compactNavigation}
          drawer={navigation}
          onHome={openHome}
          onCollapse={() => setSidebarCollapsed(true)}
        >
          <div className="grid gap-2">
            <h2 className="sidebar-label">{msg("Workspace")}</h2>
            <nav
              aria-label={msg("Workspace")}
              className="grid min-w-0 content-start gap-1"
            >
              <button
                type="button"
                className="nav-link flex items-center gap-2.5"
                aria-current={isToday ? "page" : undefined}
                onClick={() => navigate("today")}
              >
                <InterfaceIcon name={christmas ? "snowflake" : "sun"} />{" "}
                {msg("Today")}
                {snapshot && (
                  <span
                    className="task-count ml-auto"
                    aria-label={msg(
                      "{0} pending tasks",
                      todayItems.length - doneToday,
                    )}
                  >
                    {todayItems.length - doneToday}
                  </span>
                )}
              </button>
              <details
                className="task-nav-group"
                open={tasksOpen}
                onToggle={(event) => setTasksOpen(event.currentTarget.open)}
              >
                <summary className="nav-link flex items-center gap-2.5">
                  <InterfaceIcon name="list" />
                  <span className="flex-1 font-semibold">{msg("Tasks")}</span>
                  <InterfaceIcon
                    name="chevron"
                    className="task-nav-chevron size-4"
                  />
                </summary>
                <div className="grid gap-1 pl-3">
                  {inboxes
                    .filter(({ id }) => id !== "today")
                    .map(({ id, label }) => (
                      <button
                        type="button"
                        key={id}
                        aria-current={
                          section === "tasks" &&
                          !projectId &&
                          activeInbox === id
                            ? "page"
                            : undefined
                        }
                        className="nav-link flex w-full min-w-0 items-center gap-2.5"
                        onClick={() => navigate(id)}
                      >
                        <InterfaceIcon
                          name={inboxIcons[id]}
                          className="size-4 shrink-0"
                        />
                        <span>{label}</span>
                      </button>
                    ))}
                </div>
              </details>
              <button
                type="button"
                className="nav-link flex items-center gap-2.5"
                aria-current={showRoutines && !projectId ? "page" : undefined}
                onClick={openRoutines}
              >
                <InterfaceIcon name="sparkles" /> {msg("Routines")}
              </button>
              <button
                type="button"
                className="nav-link flex items-center gap-2.5"
                aria-current={showEvents && !projectId ? "page" : undefined}
                onClick={openEvents}
              >
                <InterfaceIcon name="calendar" /> {msg("Events")}
              </button>
              {layouts
                .filter(({ id }) => id !== "list")
                .map(({ id, label, icon }) => (
                  <button
                    key={id}
                    type="button"
                    className="nav-link flex items-center gap-2.5"
                    aria-current={
                      section === id && !projectId ? "page" : undefined
                    }
                    onClick={() => openSection(id === "list" ? "tasks" : id)}
                  >
                    <InterfaceIcon name={icon} /> {label}
                  </button>
                ))}
            </nav>
          </div>
          <div className="grid gap-2">
            <div className="flex items-center justify-between gap-2">
              <h2 className="sidebar-label">{msg("Projects")}</h2>
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  className="nav-link grid size-9 place-items-center p-0"
                  aria-label={msg("Reorder projects")}
                  title={msg("Reorder projects")}
                  disabled={!groups.length}
                  onClick={() => {
                    navigation.current?.close();
                    setProjectOrderingOpen(true);
                  }}
                >
                  <InterfaceIcon name="reorder" />
                </button>
                <button
                  type="button"
                  className="nav-link grid size-9 place-items-center p-0"
                  aria-label={msg("Create project")}
                  title={msg("Create project")}
                  disabled={!snapshot}
                  onClick={openProjectCreation}
                >
                  <InterfaceIcon name="plus" />
                </button>
              </div>
            </div>
            {groups.map((group) => {
              if (overview && hiddenSpaces.includes(group.id)) return null;
              return (
                <SidebarProjectList
                  key={JSON.stringify([
                    allSpaces,
                    group.id,
                    viewPreferences.sidebarProjectLimit,
                  ])}
                  group={group}
                  hidden={viewPreferences.hiddenSidebarProjects}
                  limit={viewPreferences.sidebarProjectLimit}
                  activeId={projectId}
                  open={openProject}
                  collapsed={allSpaces && collapsedSpaces.includes(group.id)}
                  toggle={
                    overview
                      ? () =>
                          viewPreferences.save({
                            collapsedSidebarSpaces: {
                              ...viewPreferences.collapsedSidebarSpaces,
                              [accountKey]: toggleId(collapsedSpaces, group.id),
                            },
                          })
                      : undefined
                  }
                  remove={(project) => {
                    navigation.current?.close();
                    setProjectDeletion(project);
                  }}
                />
              );
            })}
          </div>
        </WorkspaceSidebar>
        {!compactNavigation && sidebarCollapsed && (
          <button
            type="button"
            className="sidebar-reopen-button"
            aria-label={msg("Open sidebar")}
            onClick={() => setSidebarCollapsed(false)}
          >
            <InterfaceIcon name="chevron" className="size-4 -rotate-90" />
          </button>
        )}

        <main
          className={"app-content " + (layout === "board" ? "board-page" : "")}
        >
          {!selected && feedback}
          {workspaceSession &&
            !sharedWorkspaces.loading &&
            moveSpaces.map((source) => (
              <TaskMoveQueue
                key={source.membershipId ?? "personal"}
                session={workspaceSession}
                source={source}
                spaces={moveSpaces}
                completed={(from, task, destination) => {
                  setNotice(msg("Task moved to “{0}”.", destination));
                  if (!from.membershipId)
                    void cancelReminder(task, database).catch(() =>
                      setError(
                        msg(
                          "Task moved, but its local reminder could not be canceled.",
                        ),
                      ),
                    );
                }}
              />
            ))}
          {visibleSpaces.flatMap((origin) =>
            (origin.snapshot.moveConflicts ?? []).map((item) => (
              <div
                key={viewId(origin, item.id)}
                role="alert"
                className="mb-3 rounded-lg border border-line p-3 text-sm"
              >
                <strong>
                  {msg("Changes in “")}
                  {item.title}
                  {msg("” after the move.")}
                </strong>
                <p>
                  {msg("Saved in “")}
                  {origin.name}
                  {msg(
                    "”. Restore the task here to review changes without affecting the destination.",
                  )}
                </p>
                <button
                  className="nav-link"
                  onClick={() =>
                    void write(
                      () => origin.repositories.transfer.recoverMove(item.id),
                      msg("Task restored in “{0}”.", origin.name),
                    )
                  }
                >
                  {msg("Restore in source")}
                </button>
              </div>
            )),
          )}
          {section === "home" && (
            <HomeDashboard
              routineWidget={
                <RoutineWidget
                  spaces={visibleSpaces}
                  combined={allSpaces}
                  now={now}
                  loading={
                    visibleSpaces.length <
                    (allSpaces ? transferDestinations.length : 1)
                  }
                  readError={readError}
                  onOpen={openRoutines}
                />
              }
              cloudIntro={
                !sync?.projectUrl &&
                !viewPreferences.dismissedCloudIntro && (
                  <CloudIntro
                    open={openCloud}
                    dismiss={() =>
                      viewPreferences.save({ dismissedCloudIntro: true })
                    }
                  />
                )
              }
              showProjectTaskCounts={viewPreferences.showProjectTaskCounts}
              autoScrollDescriptions={viewPreferences.autoScrollDescriptions}
              cleanWorkspaceCovers={viewPreferences.cleanWorkspaceCovers}
              personalRepositories={personalRepositories}
              repositories={repositories}
              spaces={sharedWorkspaces.spaces}
              selectedSpaceId={selectedSpaceId}
              projects={projects}
              items={snapshot?.items ?? []}
              todayItems={todayItems}
              events={snapshot?.events ?? []}
              now={today}
              loading={sharedWorkspaces.loading}
              error={Boolean(sharedWorkspaces.error)}
              panelPreferences={viewPreferences}
              canAddWorkspace={Boolean(workspaceSession)}
              onSelectSpace={(id) => changeWorkspace(id, "default")}
              onChangeSpace={(id) => changeWorkspace(id, "home")}
              overview={overview}
              onSelectProject={openProject}
              onAddProject={openProjectCreation}
              onDeleteProject={setProjectDeletion}
              onAddWorkspace={() =>
                workspaceSession ? workspacePicker.current?.open() : openCloud()
              }
              workspaceRows={viewPreferences.dashboardWorkspaceRows}
              projectRows={viewPreferences.dashboardProjectRows}
              onWorkspaceRowsChange={(rows) =>
                viewPreferences.save({ dashboardWorkspaceRows: rows })
              }
              onProjectRowsChange={(rows) =>
                viewPreferences.save({ dashboardProjectRows: rows })
              }
              onOpenTask={openTask}
              onOpenInbox={(id) => navigate(id)}
              onOpenEvent={openOccurrence}
              onOpenAgenda={openEvents}
              onOpenCalendar={() => openSection("calendar")}
            />
          )}
          <div hidden={section === "home"}>
            <div className="page-title mb-6 flex flex-wrap items-end justify-between gap-3">
              <h1 className="min-w-0 break-words text-[clamp(1.55rem,3vw,1.95rem)] font-semibold tracking-tight">
                {heading ?? msg("Tasks")}
              </h1>
              <time
                className="date-card"
                dateTime={localStamp(today).slice(0, 10)}
              >
                <span className="grid size-7 place-items-center rounded-md bg-tint text-accent-ink">
                  <InterfaceIcon name="calendar" />
                </span>
                {formatToday(today)}
              </time>
            </div>
            {activeProject && (
              <nav
                aria-label={msg("Project contents")}
                className="mb-4 flex flex-wrap gap-2"
              >
                {(
                  [
                    { id: "tasks", label: msg("Tasks") },
                    { id: "routines", label: msg("Routines") },
                    { id: "events", label: msg("Events") },
                    { id: "board", label: msg("Board") },
                    { id: "calendar", label: msg("Calendar") },
                  ] as const
                ).map(({ id, label }) => (
                  <button
                    key={id}
                    type="button"
                    className="topbar-button px-3 aria-[current=page]:bg-tint aria-[current=page]:text-accent-ink"
                    aria-current={section === id ? "page" : undefined}
                    onClick={() => openSection(id, projectId)}
                  >
                    {label}
                  </button>
                ))}
              </nav>
            )}
            {snapshot && isToday && (
              <section className="focus-card" aria-labelledby="focus-title">
                <div className="relative z-10">
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-accent-ink">
                    <InterfaceIcon name="sparkles" />
                    {msg("Daily focus")}
                  </span>
                  <h2
                    id="focus-title"
                    className="mt-2 text-2xl font-semibold tracking-tight"
                  >
                    {msg("Your day")}
                  </h2>
                  <div className="mt-4 flex flex-wrap items-center gap-2.5 text-xs text-muted">
                    <progress
                      className="focus-progress"
                      aria-label={msg("Today's progress")}
                      value={doneToday}
                      max={todayItems.length || 1}
                    />
                    <span>
                      {doneToday} {msg("of")} {todayItems.length}{" "}
                      {msg("tasks completed")}
                    </span>
                  </div>
                </div>
                <div className="focus-art" aria-hidden="true">
                  <span className="focus-orbit" />
                  <span className="focus-orbit focus-orbit-outer" />
                  <span className="focus-symbol">
                    <InterfaceIcon name="check" className="size-8" />
                  </span>
                  <InterfaceIcon
                    name="sparkles"
                    className="absolute top-8 left-7 size-4 text-primary"
                  />
                  <InterfaceIcon
                    name="sparkles"
                    className="absolute right-4 bottom-8 size-5 text-primary"
                  />
                </div>
              </section>
            )}
            {(showEvents || isToday) &&
              (snapshot ? (
                <EventsAgenda
                  key={isToday ? "today" : (projectId ?? "all")}
                  day={isToday ? today : undefined}
                  events={scopedEvents}
                  workspaceName={
                    overview
                      ? (id) => overview.events.get(id)?.space.name
                      : undefined
                  }
                  create={(date) =>
                    setEventAction({ date, spaceId: "personal" })
                  }
                  open={openOccurrence}
                  bindings={bindings}
                />
              ) : (
                <p className="text-sm text-muted" role="status">
                  {readError
                    ? msg("Could not load events.")
                    : msg("Loading events.")}
                </p>
              ))}
            {overview &&
              (showRoutines || isToday) &&
              overview.spaces.map(
                (s) =>
                  (showRoutines || s.snapshot.routines.length > 0) && (
                    <section
                      key={s.id}
                      className={showRoutines ? "mb-4" : "empty:hidden"}
                    >
                      {showRoutines && (
                        <h2 className="mb-2 text-sm font-semibold text-accent-ink">
                          {s.name}
                        </h2>
                      )}
                      <RoutinesWorkspace
                        workspaceName={s.name}
                        mode={isToday ? "today" : "routines"}
                        routines={s.snapshot.routines}
                        projects={s.snapshot.projects}
                        editAfterCreate={viewPreferences.editAfterCreate}
                        now={now}
                        store={s.repositories.routines}
                        openRoutines={openRoutines}
                      />
                    </section>
                  ),
              )}
            {!overview &&
              showRoutines &&
              (snapshot ? (
                <RoutinesWorkspace
                  key={projectId ?? "all"}
                  mode="routines"
                  routines={snapshot.routines}
                  projects={projects}
                  projectId={projectId}
                  editAfterCreate={viewPreferences.editAfterCreate}
                  now={now}
                  store={repositories.routines}
                  openRoutines={openRoutines}
                  bindings={bindings}
                />
              ) : (
                <p className="text-sm text-muted" role="status">
                  {readError
                    ? msg("Could not load routines.")
                    : msg("Loading routines…")}
                </p>
              ))}
            {!overview && snapshot && isToday && (
              <RoutinesWorkspace
                mode="today"
                routines={snapshot.routines}
                projects={projects}
                now={now}
                store={repositories.routines}
                openRoutines={openRoutines}
                bindings={bindings}
              />
            )}
            <section
              hidden={!showTasks}
              className="task-panel"
              aria-labelledby="task-panel-title"
            >
              <div className="task-toolbar mb-4 flex flex-wrap items-center justify-between gap-2">
                <div className="task-toolbar-title flex items-center gap-2">
                  <h2 id="task-panel-title" className="font-semibold">
                    {section === "board"
                      ? activeProject
                        ? msg("Board")
                        : msg("Open tasks")
                      : section === "calendar"
                        ? msg("Calendar")
                        : isToday
                          ? msg("Today's tasks")
                          : msg("Tasks")}
                  </h2>
                  {snapshot && (
                    <span
                      className="task-count"
                      aria-label={msg("{0} incomplete tasks", openCount)}
                    >
                      {openCount}
                    </span>
                  )}
                </div>
                <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto">
                  {!selectedSpaceId && desktopWindow && layout !== "list" && (
                    <FloatButton
                      label={msg(
                        "Open {0} in a separate window",
                        layout === "board" ? msg("Board") : msg("Calendar"),
                      )}
                      onClick={() => void floatLayout()}
                      disabled={openingView}
                    />
                  )}
                  <label className="search-field min-w-0 flex-1 sm:w-52 sm:flex-none">
                    <InterfaceIcon name="search" className="size-4 shrink-0" />
                    <input
                      className="min-w-0 flex-1 text-foreground outline-none placeholder:text-muted"
                      type="search"
                      placeholder={
                        layout === "board"
                          ? msg("Search tasks")
                          : msg("Search by title")
                      }
                      aria-label={msg("Search by title")}
                      value={taskSearch}
                      onChange={(event) => setTaskSearch(event.target.value)}
                    />
                  </label>
                  <Dropdown className="relative shrink-0">
                    <summary className="topbar-button disclosure-trigger gap-1.5 px-2.5">
                      <InterfaceIcon name="reorder" />
                      <span
                        className={layout === "board" ? "max-sm:sr-only" : ""}
                      >
                        {msg("Sort by")}
                      </span>
                    </summary>
                    <div className="action-popover grid gap-2 p-2">
                      <select
                        className="field"
                        aria-label={msg("Sort tasks by")}
                        value={viewPreferences.taskSort}
                        onChange={(event) =>
                          viewPreferences.save({
                            taskSort: event.target.value as TaskSort,
                          })
                        }
                      >
                        <option value="manual">{msg("Default order")}</option>
                        <option value="date">{msg("Date")}</option>
                        <option value="name">{msg("Name")}</option>
                        <option value="status">{msg("Status")}</option>
                      </select>
                      <select
                        className="field"
                        aria-label={msg("Sort direction")}
                        value={
                          viewPreferences.taskSortDescending ? "desc" : "asc"
                        }
                        disabled={viewPreferences.taskSort === "manual"}
                        onChange={(event) =>
                          viewPreferences.save({
                            taskSortDescending: event.target.value === "desc",
                          })
                        }
                      >
                        <option value="asc">{msg("Ascending")}</option>
                        <option value="desc">{msg("Descending")}</option>
                      </select>
                    </div>
                  </Dropdown>
                  {markedIds.length > 0 && (
                    <button
                      type="button"
                      className="topbar-button gap-1.5 bg-tint px-2.5 text-accent-ink"
                      aria-label={msg("Bulk actions on selected tasks")}
                      onClick={() => setBatchOpen(true)}
                    >
                      <InterfaceIcon name="check" />
                      {msg("Selected (")}
                      {markedIds.length})
                    </button>
                  )}
                  <button
                    type="button"
                    className="topbar-button gap-1.5 px-2.5"
                    onClick={() => setFiltersOpen(true)}
                  >
                    <InterfaceIcon name="filter" />
                    {msg("Filter")}
                    {statusFilter && (
                      <span
                        className={layout === "board" ? "max-sm:sr-only" : ""}
                      >
                        {" · " + statusLabels[statusFilter]}
                      </span>
                    )}
                    {activeTags.length > 0 && " · " + activeTags.length}
                  </button>
                  {filtersOpen && (
                    <BoardDialog
                      title={msg("Filter tasks")}
                      close={() => setFiltersOpen(false)}
                    >
                      <div className="grid gap-4">
                        <label className="grid gap-1 text-sm">
                          {msg("Status")}
                          <select
                            className="field"
                            aria-label={msg("Filter by status")}
                            value={statusFilter ?? ""}
                            onChange={(e) =>
                              setStatusFilter(
                                (e.target.value as Status) || undefined,
                              )
                            }
                          >
                            <option value="">{msg("All statuses")}</option>
                            <option value="todo">{msg("Pending")}</option>
                            <option value="doing">{msg("In progress")}</option>
                            <option value="done">{msg("Done")}</option>
                          </select>
                        </label>
                        <TagPicker
                          {...tagProps}
                          readOnly={allSpaces}
                          tags={filterTags}
                          ids={activeTags}
                          change={setTagFilter}
                          filter
                        />
                        {activeTags.length > 1 && (
                          <p className="text-xs text-muted">
                            {msg("Tasks must have all selected labels.")}
                          </p>
                        )}
                        <div className="flex justify-between gap-2">
                          <button
                            type="button"
                            className="nav-link"
                            onClick={() => {
                              setTagFilter([]);
                              setStatusFilter(undefined);
                            }}
                          >
                            {msg("Clear filters")}
                          </button>
                          <Button onClick={() => setFiltersOpen(false)}>
                            {msg("View tasks")}
                          </Button>
                        </div>
                      </div>
                    </BoardDialog>
                  )}
                </div>
              </div>
              {activeTags.length > 0 && (
                <div className="mb-3 flex flex-wrap items-center gap-2">
                  <Tags tags={filterTags} ids={activeTags} />
                  <button
                    type="button"
                    className="nav-link p-1"
                    aria-label={msg("Clear label filter")}
                    onClick={() => setTagFilter([])}
                  >
                    <InterfaceIcon name="close" />
                  </button>
                </div>
              )}
              {layout !== "board" && <div className="mb-3">{quickCapture}</div>}

              {viewLoading}

              <div className="min-w-0">
                {boardOrCalendar}
                {snapshot &&
                  section === "tasks" &&
                  (visible.length ? (
                    <ul {...swipeHandlers}>
                      {visible.map((item) => {
                        const project = item.projectId
                          ? projectById.get(item.projectId)
                          : undefined;
                        const done = item.status === "done";
                        const date =
                          activeInbox === "in-progress"
                            ? dateLabel(item, latestTaskStart(item, today))
                            : dateLabel(item);
                        return (
                          <li
                            key={item.id}
                            data-task-shortcut={item.id}
                            className={`task-row ${swipeEnabled ? "[touch-action:pan-y_pinch-zoom]" : ""}`}
                          >
                            <button
                              type="button"
                              aria-label={msg("Complete task: {0}", item.title)}
                              aria-pressed={done}
                              className="task-check"
                              onClick={() =>
                                move(item.id, done ? "todo" : "done")
                              }
                            >
                              {done && (
                                <InterfaceIcon
                                  name="check"
                                  className="size-3.5"
                                />
                              )}
                            </button>
                            <button
                              type="button"
                              data-swipe-handle
                              className="min-w-0 flex-1 rounded-md py-1 text-left focus-visible:outline-2 focus-visible:outline-primary"
                              onClick={() => openTask(item.id)}
                            >
                              <span
                                className={`block text-sm font-semibold wrap-anywhere ${done ? "text-muted line-through" : ""}`}
                              >
                                {item.title}
                              </span>
                              {overview && (
                                <span className="mr-2 text-xs font-semibold wrap-anywhere text-accent-ink">
                                  {overview.tasks.get(item.id)?.space.name}
                                </span>
                              )}
                              {!viewPreferences.hideTaskTags && (
                                <Tags tags={tagProps.tags} ids={item.tagIds} />
                              )}
                              {project && (
                                <span className="project-tag max-w-full wrap-anywhere">
                                  <span
                                    aria-hidden="true"
                                    className="project-dot"
                                    style={{ backgroundColor: project.color }}
                                  />
                                  {project.name}
                                </span>
                              )}
                            </button>
                            {date && (
                              <span className="task-row-date text-xs text-muted">
                                {date}
                              </span>
                            )}
                            <div className="task-row-controls flex items-center gap-2">
                              <TaskStatusIcon item={item} now={now} />
                              {marked.has(item.id) && (
                                <span className="rounded-full bg-tint px-2 py-0.5 text-xs italic text-muted">
                                  {msg("Selected")}
                                </span>
                              )}
                              <StatusSelect
                                value={item.status}
                                onChange={(status) => move(item.id, status)}
                              />
                            </div>
                            <Dropdown
                              className="task-row-menu relative"
                              name="task-actions"
                              renderPanel={() => (
                                <div className="action-popover p-1">
                                  <button
                                    type="button"
                                    className="nav-link flex w-full items-center gap-2 whitespace-nowrap"
                                    onClick={(event) => {
                                      const anchor =
                                        event.currentTarget.closest<HTMLElement>(
                                          "[data-task-shortcut]",
                                        );
                                      closeDisclosure(event.currentTarget);
                                      if (anchor)
                                        setTagTarget({
                                          id: item.id,
                                          anchor:
                                            anchor.getBoundingClientRect(),
                                        });
                                    }}
                                  >
                                    <InterfaceIcon name="tag" />
                                    {msg("Label task")}
                                    {bindings?.tag && (
                                      <kbd
                                        aria-hidden="true"
                                        className="shortcut-key ml-auto hidden lg:inline"
                                      >
                                        {bindings.tag.toUpperCase()}
                                      </kbd>
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    className="nav-link flex w-full items-center gap-2 whitespace-nowrap"
                                    onClick={(event) => {
                                      closeDisclosure(event.currentTarget);
                                      toggleMark(item.id);
                                    }}
                                  >
                                    <InterfaceIcon name="check" />
                                    {marked.has(item.id)
                                      ? msg("Deselect task")
                                      : msg("Select task")}
                                  </button>
                                  <button
                                    type="button"
                                    className="nav-link flex w-full items-center gap-2 whitespace-nowrap"
                                    onClick={(event) => {
                                      closeDisclosure(event.currentTarget);
                                      void duplicateTask(item.id);
                                    }}
                                  >
                                    <InterfaceIcon name="copy" />
                                    {msg("Duplicate task")}
                                  </button>
                                  <button
                                    type="button"
                                    className="nav-link flex w-full items-center gap-2 whitespace-nowrap"
                                    onClick={(event) => {
                                      closeDisclosure(event.currentTarget);
                                      openTask(item.id, true);
                                    }}
                                  >
                                    <InterfaceIcon name="edit" />
                                    {msg("Edit task")}
                                  </button>
                                  <button
                                    type="button"
                                    className="nav-link flex w-full items-center gap-2 whitespace-nowrap"
                                    onClick={(event) => {
                                      closeDisclosure(event.currentTarget);
                                      setRenameId(item.id);
                                    }}
                                  >
                                    <InterfaceIcon name="edit" />
                                    {msg("Rename task")}
                                  </button>
                                  {canMove && (
                                    <button
                                      type="button"
                                      className="nav-link flex w-full items-center gap-2 whitespace-nowrap"
                                      onClick={(e) => {
                                        closeDisclosure(e.currentTarget);
                                        setMovingId(item.id);
                                      }}
                                    >
                                      <InterfaceIcon name="move" />
                                      {msg("Move to another workspace")}
                                    </button>
                                  )}
                                  {!selectedSpaceId && desktopWindow && (
                                    <button
                                      type="button"
                                      className="nav-link flex w-full items-center gap-2 whitespace-nowrap"
                                      onClick={(event) => {
                                        closeDisclosure(event.currentTarget);
                                        void floatTask(item);
                                      }}
                                    >
                                      <InterfaceIcon name="popout" />
                                      {msg("Open in window")}
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    className="nav-link flex w-full items-center gap-2 whitespace-nowrap text-danger"
                                    onClick={(event) => {
                                      closeDisclosure(event.currentTarget);
                                      setDeletion({ item });
                                    }}
                                  >
                                    <InterfaceIcon name="trash" />
                                    {msg("Delete task")}
                                  </button>
                                </div>
                              )}
                            >
                              <summary
                                className="nav-link disclosure-trigger grid size-9 place-items-center p-0"
                                aria-label={msg("Options for {0}", item.title)}
                              >
                                <InterfaceIcon
                                  name="more"
                                  className="size-5 text-foreground [stroke-width:3]"
                                />
                              </summary>
                            </Dropdown>
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <p className="border-t border-line p-6 text-center text-sm text-muted">
                      {msg("No tasks in this view.")}
                    </p>
                  ))}
              </div>
            </section>
          </div>
        </main>
      </div>

      {projectCreationOpen && (
        <ProjectCreationDialog
          spaces={overview?.spaces}
          save={createProject}
          close={() => setProjectCreationOpen(false)}
        />
      )}
      {projectOrderingOpen && (
        <ProjectOrderDialog
          groups={groups}
          combined={allSpaces}
          account={accountKey}
          preferences={viewPreferences}
          close={() => setProjectOrderingOpen(false)}
        />
      )}
      {taskDetail}
      {renameDialog}
      {quickTags}
      {batchOpen && snapshot && (
        <BatchTasksDialog
          items={snapshot.items}
          markedItems={markedItems}
          projects={batchProjects}
          tags={batchTags}
          mixedSpaces={batchMixedSpaces}
          onReplaceMarked={(ids) => setMarked(new Set(ids))}
          onAddMarked={(ids) =>
            setMarked((current) => new Set([...current, ...ids]))
          }
          onRemoveMarked={(ids) => {
            const remove = new Set(ids);
            setMarked(
              (current) =>
                new Set([...current].filter((id) => !remove.has(id))),
            );
          }}
          onClearMarked={() => setMarked(new Set())}
          onAssignProject={batchAssignProject}
          onMoveDate={batchMoveDate}
          onChangeStatus={batchChangeStatus}
          onChangeTags={batchChangeTags}
          onDeleteMarked={() => {
            setBatchOpen(false);
            setDeletion({ ids: markedIds, scope: "marked" });
          }}
          close={() => setBatchOpen(false)}
        />
      )}
      {deleteConfirmation}
      {eventDialog}

      {moving && canMove && (
        <MoveTaskDialog
          key={"move-" + movingId}
          item={moving.item}
          source={moving.space}
          destinations={transferDestinations}
          close={() => setMovingId(undefined)}
          move={async (destination, projectId) => {
            const target = moveSpaces.find(
              (space) => space.id === destination.id,
            );
            if (!target) throw new Error(msg("Destination unavailable."));
            await moving.space.repositories.transfer.requestMove(
              moving.item.id,
              target.id,
              target.membershipId,
              projectId,
            );
            setError("");
            setSelectedId(undefined);
          }}
        />
      )}
      {!selected && confirmation}
      {viewPreferences.backToTop && <BackToTop />}
      {projectDeletion && (
        <DeleteConfirmation
          title={msg("Delete project and its contents?")}
          confirmLabel={msg("Delete project")}
          onCancel={() => setProjectDeletion(undefined)}
          onConfirm={async () => {
            const source = overview?.projects.get(projectDeletion.id);
            if (overview && !source)
              throw new Error(msg("This project is no longer available."));
            const ids = await (
              source?.space.repositories ?? repositories
            ).projects.remove(source?.project.id ?? projectDeletion.id);
            const removed = new Set(
              source ? ids.map((id) => viewId(source.space, id)) : ids,
            );
            setProjectDeletion(undefined);
            if (projectId === projectDeletion.id) navigate("all");
            setMarked(
              (current) =>
                new Set([...current].filter((id) => !removed.has(id))),
            );
            setNotice(msg("Project and contents deleted."));
            if (!space && !source?.space.shared) {
              try {
                await cancelReminders(ids, database);
              } catch {
                setError(
                  msg(
                    "Project deleted, but local task reminders could not be canceled.",
                  ),
                );
              }
            }
          }}
        >
          {msg("This will delete “{0}”", projectDeletion.name)}
          {overview &&
            msg(
              " from {0}",
              overview.projects.get(projectDeletion.id)?.space.name,
            )}{" "}
          {msg(
            "along with all associated tasks, routines and event series. This change will sync to your other devices.",
          )}
        </DeleteConfirmation>
      )}

      {reminderAlert && (
        <div className="fixed right-4 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-30 flex max-w-[calc(100%-2rem)] items-center gap-2 rounded-xl border border-line bg-paper p-3 shadow-lg">
          <InterfaceIcon name="bell" className="size-4 shrink-0 text-primary" />
          <p role="status" className="text-sm wrap-anywhere">
            {reminderTitle
              ? msg("Reminder: {0}", reminderTitle)
              : eventAlert
                ? msg("You have an Organify reminder.")
                : msg("You have a pending task.")}
          </p>
          <CloseDialogButton onClick={() => setReminderAlert(undefined)} />
        </div>
      )}

      <Dialog
        ref={palette}
        aria-labelledby="commands-title"
        className="m-auto w-[min(32rem,calc(100%-2rem))] rounded-xl border border-line bg-paper p-4 text-foreground shadow-xl backdrop:bg-black/35"
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 id="commands-title" className="font-semibold">
            {msg("Commands")}
          </h2>
          <CloseDialogButton onClick={() => palette.current?.close()} />
        </div>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const command = commands[0];
            if (command && !command.disabled) {
              palette.current?.close();
              command.run();
            }
          }}
        >
          <input
            autoFocus
            className="field mb-2 w-full"
            aria-label={msg("Search commands")}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={msg("Search commands")}
          />
        </form>
        {commands.length ? (
          <ul className="grid max-h-64 gap-1 overflow-auto">
            {commands.map(({ label, run, disabled }, index) => (
              <li key={`${index}-${label}`}>
                <button
                  type="button"
                  className="nav-link w-full disabled:opacity-50"
                  disabled={disabled}
                  onClick={() => {
                    palette.current?.close();
                    run();
                  }}
                >
                  {label}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">{msg("No matching commands.")}</p>
        )}
      </Dialog>
    </div>
  );
}
