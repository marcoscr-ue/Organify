import { msg } from "./i18n";
import { useMemo, useState } from "react";
import type { Id, Item, Project, Status, TaskTag } from "@organify/core";
import { Button } from "@/components/ui/button";
import {
  batchDateUnitLabels,
  matchTasksByRegex,
  type BatchDateChange,
  type BatchDateUnit,
} from "./batch-tasks";
import { InterfaceIcon } from "./interface-icon";
import { ProjectSelect, StatusSelect } from "./task-controls";
import { BoardDialog, TagIcon } from "./task-tags";

type BatchAction = "project" | "date" | "status" | "tags" | "delete";

const actionTabs: { id: BatchAction; label: string }[] = [
  { id: "project", label: msg("Project") },
  { id: "date", label: msg("Date") },
  { id: "status", label: msg("Status") },
  { id: "tags", label: msg("Labels") },
  { id: "delete", label: msg("Delete") },
];

export function BatchTasksDialog({
  items,
  markedItems,
  projects,
  tags,
  mixedSpaces,
  onReplaceMarked,
  onAddMarked,
  onRemoveMarked,
  onClearMarked,
  onAssignProject,
  onMoveDate,
  onChangeStatus,
  onChangeTags,
  onDeleteMarked,
  close,
}: {
  items: Item[];
  markedItems: Item[];
  projects: Project[];
  tags: TaskTag[];
  mixedSpaces: boolean;
  onReplaceMarked: (ids: Id[]) => void;
  onAddMarked: (ids: Id[]) => void;
  onRemoveMarked: (ids: Id[]) => void;
  onClearMarked: () => void;
  onAssignProject: (projectId: Id | undefined) => Promise<void>;
  onMoveDate: (change: BatchDateChange) => Promise<void>;
  onChangeStatus: (status: Status) => Promise<void>;
  onChangeTags: (action: "add" | "remove", tagIds: Id[]) => Promise<void>;
  onDeleteMarked: () => void;
  close: () => void;
}) {
  const [pattern, setPattern] = useState("");
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [action, setAction] = useState<BatchAction>("project");
  const [projectId, setProjectId] = useState("");
  const [dateMode, setDateMode] = useState<"shift" | "fixed" | "clear">(
    "shift",
  );
  const [direction, setDirection] = useState<"add" | "subtract">("add");
  const [amount, setAmount] = useState("1");
  const [unit, setUnit] = useState<BatchDateUnit>("days");
  const [fixedDate, setFixedDate] = useState(() => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  });
  const [fixedAllDay, setFixedAllDay] = useState(true);
  const [fixedTime, setFixedTime] = useState("09:00");
  const [status, setStatus] = useState<Status>("done");
  const [tagMode, setTagMode] = useState<"add" | "remove">("add");
  const [selectedTags, setSelectedTags] = useState<Id[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [helpOpen, setHelpOpen] = useState(false);

  const regexResult = useMemo(
    () => matchTasksByRegex(items, pattern, caseSensitive),
    [items, pattern, caseSensitive],
  );

  const datedCount = useMemo(
    () => markedItems.filter((item) => Boolean(item.start || item.due)).length,
    [markedItems],
  );
  const undatedCount = markedItems.length - datedCount;

  const parsedAmount = Number.parseInt(amount, 10);
  const validShift = Number.isInteger(parsedAmount) && parsedAmount >= 1;

  function toggleTag(id: Id) {
    setSelectedTags((current) =>
      current.includes(id)
        ? current.filter((tagId) => tagId !== id)
        : [...current, id],
    );
  }

  async function applyAction() {
    if (busy || !markedItems.length) return;
    setError("");
    if (action === "delete") {
      onDeleteMarked();
      return;
    }
    setBusy(true);
    try {
      if (action === "project") {
        if (mixedSpaces && projectId) {
          throw new Error(
            msg("To assign a project, select tasks in one workspace."),
          );
        }
        await onAssignProject(projectId || undefined);
      } else if (action === "date") {
        if (dateMode === "shift") {
          if (!validShift) {
            throw new Error(msg("Enter an integer of at least 1."));
          }
          await onMoveDate({
            mode: "shift",
            direction,
            amount: parsedAmount,
            unit,
          });
        } else if (dateMode === "fixed") {
          if (!fixedDate) {
            throw new Error(msg("Choose a valid date."));
          }
          await onMoveDate({
            mode: "fixed",
            date: fixedDate,
            time: fixedAllDay ? undefined : fixedTime,
            allDay: fixedAllDay,
          });
        } else {
          await onMoveDate({ mode: "clear" });
        }
      } else if (action === "status") {
        await onChangeStatus(status);
      } else if (action === "tags") {
        if (mixedSpaces) {
          throw new Error(
            msg("To change labels, select tasks in one workspace."),
          );
        }
        if (!selectedTags.length) {
          throw new Error(msg("Select at least one label."));
        }
        await onChangeTags(tagMode, selectedTags);
      }
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : msg("Could not apply bulk action."),
      );
    } finally {
      setBusy(false);
    }
  }

  const canApply =
    !busy &&
    markedItems.length > 0 &&
    (action === "delete" ||
      action === "status" ||
      (action === "project" && (!mixedSpaces || !projectId)) ||
      (action === "date" &&
        (dateMode === "clear"
          ? datedCount > 0
          : dateMode === "fixed"
            ? Boolean(fixedDate)
            : validShift && datedCount > 0)) ||
      (action === "tags" && !mixedSpaces && selectedTags.length > 0));

  return (
    <BoardDialog
      title={msg("Bulk task cleanup")}
      close={() => {
        if (!busy) close();
      }}
    >
      <div className="grid gap-4 text-sm">
        <section className="grid gap-2 rounded-lg border border-line bg-panel/40 p-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-semibold">
              {msg("Select by regular expression")}
            </h3>
            <span className="text-xs text-muted">
              {pattern
                ? regexResult.error
                  ? msg("Invalid regex")
                  : `${regexResult.ids.length} ${regexResult.ids.length === 1 ? msg("match") : msg("matches")}`
                : msg("{0} tasks", items.length)}
            </span>
          </div>
          <input
            className="field w-full"
            aria-label={msg("Regular expression to filter titles")}
            placeholder={msg("E.g. ^\\[TEMP\\] or meeting")}
            value={pattern}
            disabled={busy}
            onChange={(e) => setPattern(e.target.value)}
          />
          <label className="flex items-center gap-2 text-xs text-muted">
            <input
              type="checkbox"
              checked={caseSensitive}
              disabled={busy}
              onChange={(e) => setCaseSensitive(e.target.checked)}
            />
            {msg("Match case")}
          </label>
          {regexResult.error && (
            <p role="alert" className="text-xs text-danger">
              {regexResult.error}
            </p>
          )}
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              className="topbar-button px-3 disabled:opacity-50"
              disabled={
                busy ||
                !pattern ||
                Boolean(regexResult.error) ||
                !regexResult.ids.length
              }
              onClick={() => onAddMarked(regexResult.ids)}
            >
              {msg("Add")}
            </button>
            <button
              type="button"
              className="topbar-button px-3 disabled:opacity-50"
              disabled={busy || !pattern || Boolean(regexResult.error)}
              onClick={() => onReplaceMarked(regexResult.ids)}
            >
              {msg("Replace")}
            </button>
            <button
              type="button"
              className="topbar-button px-3 disabled:opacity-50"
              disabled={
                busy ||
                !pattern ||
                Boolean(regexResult.error) ||
                !regexResult.ids.length
              }
              onClick={() => onRemoveMarked(regexResult.ids)}
            >
              {msg("Deselect")}
            </button>
          </div>
        </section>

        <div className="flex items-center justify-between gap-2 rounded-lg bg-tint px-3 py-2 text-xs text-accent-ink">
          <span className="font-semibold">
            {markedItems.length}{" "}
            {markedItems.length === 1
              ? msg("selected task")
              : msg("selected tasks")}
            {mixedSpaces ? msg(" (multiple workspaces)") : ""}
          </span>
          {markedItems.length > 0 && (
            <button
              type="button"
              className="font-medium underline-offset-2 hover:underline"
              disabled={busy}
              onClick={onClearMarked}
            >
              {msg("Clear selection")}
            </button>
          )}
        </div>

        <div
          role="tablist"
          aria-label={msg("Bulk action")}
          className="flex flex-wrap gap-1 border-b border-line pb-2"
        >
          {actionTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={action === tab.id}
              disabled={busy}
              onClick={() => {
                setAction(tab.id);
                setError("");
              }}
              className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                action === tab.id
                  ? tab.id === "delete"
                    ? "bg-danger-button text-white"
                    : "bg-primary text-white"
                  : "text-muted hover:bg-panel hover:text-foreground"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {action === "project" && (
          <div className="grid gap-2">
            {mixedSpaces ? (
              <p className="text-xs text-muted">
                {msg(
                  "Selected tasks span multiple workspaces. Remove their project or select tasks in one workspace.",
                )}
              </p>
            ) : (
              <label className="grid gap-1">
                {msg("Assign project")}
                <ProjectSelect
                  value={projectId}
                  onChange={setProjectId}
                  projects={projects}
                />
              </label>
            )}
          </div>
        )}

        {action === "date" && (
          <div className="grid gap-3">
            <div className="flex flex-wrap gap-3 text-xs">
              <label className="flex items-center gap-1.5">
                <input
                  type="radio"
                  name="batch-date-mode"
                  checked={dateMode === "shift"}
                  onChange={() => setDateMode("shift")}
                />
                {msg("Add or subtract")}
              </label>
              <label className="flex items-center gap-1.5">
                <input
                  type="radio"
                  name="batch-date-mode"
                  checked={dateMode === "fixed"}
                  onChange={() => setDateMode("fixed")}
                />
                {msg("Fixed date")}
              </label>
              <label className="flex items-center gap-1.5">
                <input
                  type="radio"
                  name="batch-date-mode"
                  checked={dateMode === "clear"}
                  onChange={() => setDateMode("clear")}
                />
                {msg("Remove date")}
              </label>
            </div>

            {dateMode === "shift" && (
              <div className="grid grid-cols-[1fr_5rem_1fr] gap-2">
                <select
                  className="field"
                  aria-label={msg("Shift direction")}
                  value={direction}
                  onChange={(e) =>
                    setDirection(e.target.value as "add" | "subtract")
                  }
                >
                  <option value="add">{msg("Add time")}</option>
                  <option value="subtract">{msg("Subtract")}</option>
                </select>
                <input
                  type="number"
                  min={1}
                  step={1}
                  className="field"
                  aria-label={msg("Amount")}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                />
                <select
                  className="field"
                  aria-label={msg("Unit")}
                  value={unit}
                  onChange={(e) => setUnit(e.target.value as BatchDateUnit)}
                >
                  {(Object.keys(batchDateUnitLabels) as BatchDateUnit[]).map(
                    (key) => (
                      <option key={key} value={key}>
                        {batchDateUnitLabels[key]}
                      </option>
                    ),
                  )}
                </select>
              </div>
            )}

            {dateMode === "fixed" && (
              <div className="grid gap-2">
                <label className="grid gap-1">
                  {msg("Date")}
                  <input
                    type="date"
                    className="field"
                    value={fixedDate}
                    onChange={(e) => setFixedDate(e.target.value)}
                  />
                </label>
                <label className="flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={fixedAllDay}
                    onChange={(e) => setFixedAllDay(e.target.checked)}
                  />
                  {msg("All day")}
                </label>
                {!fixedAllDay && (
                  <label className="grid gap-1">
                    {msg("Time")}
                    <input
                      type="time"
                      className="field"
                      value={fixedTime}
                      onChange={(e) => setFixedTime(e.target.value)}
                    />
                  </label>
                )}
              </div>
            )}

            {dateMode !== "fixed" &&
              undatedCount > 0 &&
              markedItems.length > 0 && (
                <p className="text-xs text-muted">
                  {datedCount}{" "}
                  {datedCount === 1
                    ? msg("task has a date.")
                    : msg("tasks have a date.")}{" "}
                  {msg("Skipping")}{" "}
                  {undatedCount === 1
                    ? msg("1 task")
                    : msg("{0} tasks", undatedCount)}{" "}
                  {msg("without a date.")}
                </p>
              )}
          </div>
        )}

        {action === "status" && (
          <label className="grid gap-1">
            {msg("New status")}
            <StatusSelect value={status} onChange={setStatus} />
          </label>
        )}

        {action === "tags" && (
          <div className="grid gap-2">
            {mixedSpaces ? (
              <p className="text-xs text-muted">
                {msg(
                  "Selected tasks span multiple workspaces. Select tasks in one workspace to add or remove labels.",
                )}
              </p>
            ) : !tags.length ? (
              <p className="text-xs text-muted">
                {msg("This workspace has no board labels.")}
              </p>
            ) : (
              <>
                <div className="flex gap-3 text-xs">
                  <label className="flex items-center gap-1.5">
                    <input
                      type="radio"
                      name="batch-tag-mode"
                      checked={tagMode === "add"}
                      onChange={() => setTagMode("add")}
                    />
                    {msg("Add labels")}
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input
                      type="radio"
                      name="batch-tag-mode"
                      checked={tagMode === "remove"}
                      onChange={() => setTagMode("remove")}
                    />
                    {msg("Remove labels")}
                  </label>
                </div>
                <div className="flex max-h-44 flex-wrap gap-1.5 overflow-y-auto py-1">
                  {tags.map((tag) => {
                    const active = selectedTags.includes(tag.id);
                    return (
                      <button
                        key={tag.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => toggleTag(tag.id)}
                        className={`flex items-center gap-1.5 rounded-lg border px-2 py-1 text-xs ${
                          active
                            ? "border-primary bg-tint text-accent-ink"
                            : "border-line hover:bg-panel"
                        }`}
                      >
                        <TagIcon color={tag.color} />
                        <span className="wrap-anywhere">{tag.name}</span>
                        {active && (
                          <InterfaceIcon
                            name="check"
                            className="size-3.5 shrink-0"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        )}

        {action === "delete" && (
          <p className="text-xs text-muted">
            {msg(
              "You'll be asked to confirm before deleting selected tasks, including those hidden by filters.",
            )}
          </p>
        )}

        {error && (
          <p role="alert" className="text-xs text-danger">
            {error}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
          <button
            type="button"
            className="nav-link px-2 text-xs text-primary"
            onClick={() => setHelpOpen(true)}
          >
            {msg("How does it work?")}
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="nav-link disabled:opacity-50"
              disabled={busy}
              onClick={close}
            >
              {msg("Close")}
            </button>
            <Button
              type="button"
              disabled={!canApply}
              className={
                action === "delete"
                  ? "bg-danger-button text-white hover:bg-danger-button/90"
                  : undefined
              }
              onClick={() => void applyAction()}
            >
              {action === "delete"
                ? msg("Delete selected")
                : busy
                  ? msg("Applying…")
                  : msg("Apply")}
            </Button>
          </div>
        </div>
      </div>
      {helpOpen && (
        <BoardDialog
          title={msg("How does it work?")}
          close={() => setHelpOpen(false)}
        >
          <div className="grid gap-4 text-sm">
            <section className="grid gap-1.5">
              <h3 className="font-semibold">{msg("Selection buttons")}</h3>
              <ul className="grid gap-1 text-xs text-muted">
                <li>
                  <strong className="text-foreground">{msg("Add:")}</strong>{" "}
                  {msg("select matches and keep the current selection.")}
                </li>
                <li>
                  <strong className="text-foreground">{msg("Replace:")}</strong>{" "}
                  {msg("clear the selection and select only matches.")}
                </li>
                <li>
                  <strong className="text-foreground">
                    {msg("Deselect:")}
                  </strong>{" "}
                  {msg("remove only matches from the selection.")}
                </li>
                <li>
                  <strong className="text-foreground">
                    {msg("Clear selection:")}
                  </strong>{" "}
                  {msg("deselect all tasks.")}
                </li>
              </ul>
            </section>

            <section className="grid gap-1.5">
              <h3 className="font-semibold">{msg("Regex examples")}</h3>
              <ul className="grid gap-1.5 text-xs text-muted">
                <li>
                  <code className="rounded bg-panel px-1 py-0.5 text-foreground">
                    {msg("meeting")}
                  </code>{" "}
                  {msg("— Titles containing “meeting”.")}
                </li>
                <li>
                  <code className="rounded bg-panel px-1 py-0.5 text-foreground">
                    ^\[TEMP\]
                  </code>{" "}
                  {msg("— Titles starting with “[TEMP]” (")}
                  <code>^</code> {msg("= start,")} <code>\</code>{" "}
                  {msg("escapes brackets).")}
                </li>
                <li>
                  <code className="rounded bg-panel px-1 py-0.5 text-foreground">
                    2026$
                  </code>{" "}
                  {msg("— Titles ending in “2026” (")}
                  <code>$</code> {msg("= end).")}
                </li>
                <li>
                  <code className="rounded bg-panel px-1 py-0.5 text-foreground">
                    {msg("urgent|important")}
                  </code>{" "}
                  {msg("— Titles containing “urgent” or “important” (")}
                  <code>|</code> {msg("= OR).")}
                </li>
                <li>
                  <code className="rounded bg-panel px-1 py-0.5 text-foreground">
                    {msg("Invoice \\d+")}
                  </code>{" "}
                  {msg("— “Invoice ” followed by one or more digits (")}
                  <code>\d+</code>).
                </li>
                <li>
                  <code className="rounded bg-panel px-1 py-0.5 text-foreground">
                    {msg("^Purchase")}
                  </code>{" "}
                  {msg("— Titles starting with “Purchase”.")}
                </li>
              </ul>
              <p className="text-xs text-muted">
                {msg(
                  "Matching ignores case by default. Check the box to match case.",
                )}
              </p>
            </section>

            <section className="grid gap-1.5">
              <h3 className="font-semibold">{msg("Bulk actions")}</h3>
              <ul className="grid gap-1 text-xs text-muted">
                <li>
                  <strong className="text-foreground">{msg("Project:")}</strong>{" "}
                  {msg("assign a project or leave tasks without a project.")}
                </li>
                <li>
                  <strong className="text-foreground">{msg("Date:")}</strong>{" "}
                  {msg(
                    "add or subtract minutes, hours, days, weeks or months (skips undated tasks), set a fixed date or remove the date.",
                  )}
                </li>
                <li>
                  <strong className="text-foreground">{msg("Status:")}</strong>{" "}
                  {msg("set tasks to Pending, In progress or Done.")}
                </li>
                <li>
                  <strong className="text-foreground">{msg("Labels:")}</strong>{" "}
                  {msg(
                    "add or remove board labels without affecting other labels.",
                  )}
                </li>
                <li>
                  <strong className="text-foreground">{msg("Delete:")}</strong>{" "}
                  {msg("ask for confirmation before deleting selected tasks.")}
                </li>
              </ul>
            </section>

            <div className="flex justify-end border-t border-line pt-3">
              <Button type="button" onClick={() => setHelpOpen(false)}>
                {msg("Got it")}
              </Button>
            </div>
          </div>
        </BoardDialog>
      )}
    </BoardDialog>
  );
}
