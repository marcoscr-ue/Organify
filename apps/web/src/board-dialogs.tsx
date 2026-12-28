import { msg } from "./i18n";
import { useState } from "react";
import {
  columnIcons,
  defaultColumns,
  statuses,
  type BoardColumn,
  type Id,
  type Item,
} from "@organify/core";
import { Button } from "./components/ui/button";
import { InterfaceIcon } from "./interface-icon";
import { BoardDialog, TagPicker, type TagProps } from "./task-tags";
import { statusLabels } from "./task-controls";

export function columnName(c: BoardColumn) {
  return defaultColumns.some((d) => d.id === c.id && d.name === c.name)
    ? statusLabels[c.status]
    : c.name;
}
const iconNames = {
  dot: msg("Dot"),
  clock: msg("Clock"),
  inbox: msg("Inbox"),
  flame: msg("Flame"),
  check: msg("Done"),
  calendar: msg("Calendar"),
  sparkles: msg("Ideas"),
  brush: msg("Design"),
};
export function ColumnIcon({ column }: { column: BoardColumn }) {
  return (
    <span className="shrink-0" style={{ color: column.color }}>
      {column.icon === "dot" ? (
        <span className="block size-2.5 rounded-full bg-current" />
      ) : (
        <InterfaceIcon name={column.icon} className="size-[1.125rem]" />
      )}
    </span>
  );
}
export function ColumnEditor({
  projectId,
  column,
  columns,
  store,
  close,
  saved,
}: Pick<TagProps, "store"> & {
  projectId?: Id;
  column?: BoardColumn;
  columns: BoardColumn[];
  close: () => void;
  saved: (id: Id) => void;
}) {
  const [draft, set] = useState<BoardColumn>(
    column
      ? { ...column, name: columnName(column) }
      : {
          id: "",
          name: "",
          color: "#8c63d5",
          order: "",
          status: "doing",
          icon: "dot",
        },
  );
  const [position, setPosition] = useState(
    column
      ? columns.indexOf(column)
      : Math.max(
          0,
          columns.findIndex((c) => c.id === "done"),
        ),
  );
  const [removing, setRemoving] = useState(false);
  const [destination, setDestination] = useState<Id>(draft.status);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const standard = defaultColumns.some((c) => c.id === column?.id);
  async function submit() {
    if (busy) return;
    setBusy(true);
    try {
      if (removing && column)
        await store.removeColumn(projectId, column.id, destination);
      else {
        const id = await store.saveColumn(
          projectId,
          {
            ...draft,
            name:
              column && draft.name === columnName(column)
                ? column.name
                : draft.name,
            id: column?.id,
          },
          position,
        );
        if (!draft.archived && (!column || column.archived)) saved(id);
      }
      close();
    } catch (e) {
      setError(
        e instanceof Error ? e.message : msg("Could not save the column."),
      );
      setBusy(false);
    }
  }
  return (
    <BoardDialog
      title={
        removing
          ? msg("Delete column")
          : column
            ? msg("Edit column")
            : msg("New column")
      }
      close={() => {
        if (!busy) close();
      }}
    >
      <form
        className="grid gap-3 text-sm"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        {removing ? (
          <>
            <p>
              {msg("Tasks in “")}
              {column && columnName(column)}
              {msg("” will be kept.")}
            </p>
            <label className="grid gap-1">
              {msg("Transfer to")}
              <select
                className="field"
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
              >
                {columns
                  .filter((c) => c !== column && !c.archived)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {columnName(c)}
                    </option>
                  ))}
              </select>
            </label>
          </>
        ) : (
          <>
            <div className="flex items-end gap-3">
              <label className="grid min-w-0 flex-1 gap-1">
                {msg("Name")}
                <input
                  className="field min-w-0"
                  autoFocus
                  required
                  maxLength={48}
                  value={draft.name}
                  onChange={(e) => set({ ...draft, name: e.target.value })}
                />
              </label>
              <label className="grid gap-1">
                {msg("Color")}
                <input
                  type="color"
                  className="h-10 w-14 rounded-lg border border-line p-1"
                  value={draft.color}
                  onChange={(e) => set({ ...draft, color: e.target.value })}
                />
              </label>
            </div>
            <div className="flex flex-wrap gap-1">
              {columnIcons.map((icon) => (
                <button
                  type="button"
                  className="nav-link grid size-10 place-items-center p-0"
                  key={icon}
                  title={iconNames[icon]}
                  aria-label={iconNames[icon]}
                  aria-pressed={draft.icon === icon}
                  onClick={() => set({ ...draft, icon })}
                >
                  <ColumnIcon column={{ ...draft, icon }} />
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="grid gap-1">
                {msg("Status")}
                <select
                  className="field min-w-0"
                  disabled={standard}
                  value={draft.status}
                  onChange={(e) =>
                    set({
                      ...draft,
                      status: e.target.value as BoardColumn["status"],
                    })
                  }
                >
                  {statuses.map((status) => (
                    <option key={status} value={status}>
                      {statusLabels[status]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1">
                {msg("Position")}
                <select
                  className="field"
                  value={position}
                  onChange={(e) => setPosition(+e.target.value)}
                >
                  {Array.from(
                    { length: columns.length + Number(!column) },
                    (_, i) => (
                      <option key={i} value={i}>
                        {i + 1}
                      </option>
                    ),
                  )}
                </select>
              </label>
              <label className="grid gap-1">
                {msg("Order")}
                <select
                  className="field min-w-0"
                  value={draft.sort ?? ""}
                  onChange={(e) =>
                    set({
                      ...draft,
                      sort:
                        (e.target.value as BoardColumn["sort"]) || undefined,
                    })
                  }
                >
                  <option value="">{msg("Board order")}</option>
                  <option value="date">{msg("Date")}</option>
                  <option value="name">{msg("Name")}</option>
                </select>
              </label>
              <label className="grid gap-1">
                {msg("Task limit")}
                <input
                  type="number"
                  className="field min-w-0"
                  min={1}
                  max={999}
                  placeholder={msg("No limit")}
                  value={draft.limit ?? ""}
                  onChange={(e) =>
                    set({
                      ...draft,
                      limit: e.target.value ? +e.target.value : undefined,
                    })
                  }
                />
              </label>
            </div>
            {column && !standard && (
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={!!draft.archived}
                  onChange={(e) =>
                    set({ ...draft, archived: e.target.checked })
                  }
                />
                {msg("Archive column")}
              </label>
            )}
            <p className="text-xs text-muted">
              {draft.archived
                ? msg(
                    "Tasks will appear under their original status until you restore the column.",
                  )
                : column && column.status !== draft.status
                  ? msg(
                      "Saving will update the status of every task in this column.",
                    )
                  : standard
                    ? msg(
                        "This column contains tasks of this status without a custom column.",
                      )
                    : msg("Tasks moved here will be marked “") +
                      statusLabels[draft.status] +
                      msg("” in all views.")}
            </p>
          </>
        )}
        {error && (
          <p role="alert" className="text-danger">
            {error}
          </p>
        )}
        <div className="mt-1 flex flex-wrap justify-end gap-1">
          {column && !standard && !removing && (
            <button
              type="button"
              className="nav-link mr-auto text-danger"
              onClick={() => setRemoving(true)}
            >
              {msg("Delete")}
            </button>
          )}
          <button
            type="button"
            className="nav-link"
            onClick={close}
            disabled={busy}
          >
            {msg("Cancel")}
          </button>
          <Button
            type="submit"
            disabled={busy || (!removing && !draft.name.trim())}
          >
            {removing ? msg("Delete column") : msg("Save")}
          </Button>
        </div>
      </form>
    </BoardDialog>
  );
}

export function CardActions({
  item,
  columns,
  current,
  close,
  update,
  edit,
  remove,
  duplicate,
  moveWorkspace,
  ...tagProps
}: TagProps & {
  item: Item;
  columns: BoardColumn[];
  current: Id;
  close: () => void;
  update: (column?: Id, ids?: Id[]) => Promise<boolean>;
  edit: () => void;
  remove: () => void;
  duplicate: () => void;
  moveWorkspace?: () => void;
}) {
  const [tags, setTags] = useState<Id[]>();
  const [dest, setDest] = useState<Id>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function save() {
    setBusy(true);
    if (await update(dest, tags)) close();
    else {
      setFailed(true);
      setBusy(false);
    }
  }
  return (
    <BoardDialog
      title={item.title}
      close={() => {
        if (!busy) close();
      }}
    >
      <div className="grid gap-4">
        <label className="grid gap-1 text-sm">
          {msg("Move to")}
          <select
            className="field"
            value={dest ?? current}
            onChange={(e) => setDest(e.target.value)}
          >
            {columns.map((c) => (
              <option key={c.id} value={c.id}>
                {columnName(c)}
              </option>
            ))}
          </select>
        </label>
        <TagPicker {...tagProps} ids={tags ?? item.tagIds} change={setTags} />
        <div className="flex flex-wrap gap-1 border-y border-line py-2">
          <button
            className="nav-link flex items-center gap-2"
            onClick={() => {
              close();
              edit();
            }}
          >
            <InterfaceIcon name="edit" />
            {msg("Edit")}
          </button>
          <button
            className="nav-link flex items-center gap-2"
            onClick={() => {
              close();
              duplicate();
            }}
          >
            <InterfaceIcon name="copy" />
            {msg("Duplicate")}
          </button>
          {moveWorkspace && (
            <button
              className="nav-link flex items-center gap-2"
              onClick={() => {
                close();
                moveWorkspace();
              }}
            >
              <InterfaceIcon name="move" />
              {msg("Move to another workspace")}
            </button>
          )}
          <button
            className="nav-link flex items-center gap-2 text-danger"
            onClick={() => {
              close();
              remove();
            }}
          >
            <InterfaceIcon name="trash" />
            {msg("Delete")}
          </button>
        </div>
        {failed && (
          <p role="alert" className="text-sm text-danger">
            {msg(
              "Could not save. Check that the task and column are still available.",
            )}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button className="nav-link" disabled={busy} onClick={close}>
            {msg("Cancel")}
          </button>
          <Button onClick={save} disabled={busy}>
            {msg("Save")}
          </Button>
        </div>
      </div>
    </BoardDialog>
  );
}
