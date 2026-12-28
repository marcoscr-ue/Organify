import { msg, locale } from "./i18n";
import {
  closestCenter,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type KeyboardCoordinateGetter,
  type DragEndEvent,
} from "@dnd-kit/core";
import { useEffect, useRef, useState, type ReactNode } from "react";
import * as Y from "yjs";
import {
  boardColumns,
  taskColumn,
  taskDuration,
  type BoardColumn,
  type Id,
  type Item,
  type Project,
} from "@organify/core";
import type { TaskRepositories, TaskSnapshot } from "@organify/storage";
import { TaskStatusIcon } from "./task-controls";
import { InterfaceIcon } from "./interface-icon";
import { BoardDialog, Tags } from "./task-tags";
import {
  columnName,
  ColumnEditor,
  ColumnIcon,
  CardActions,
} from "./board-dialogs";
import type { Overview, TaskSource } from "./workspace-overview";
import { sortTasks } from "./task-sort";
import { isOverdue } from "./task-deadline";
import { Button } from "./components/ui/button";

type Settings = {
  closed: Id[];
  focus?: Id;
  single: boolean;
  density: "compact" | "normal" | "detailed";
  dots: boolean;
};
function preferences(key: string): Settings {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? "null");
    if (
      saved &&
      Array.isArray(saved.closed) &&
      ["compact", "normal", "detailed"].includes(saved.density)
    )
      return saved;
  } catch {
    /* Local settings are optional. */
  }
  return { closed: [], single: false, density: "normal", dots: false };
}

const collision: CollisionDetection = (args) => {
  const columns = args.droppableContainers.filter(
    (c) => c.data.current?.kind === "column",
  );
  if (!args.pointerCoordinates)
    return closestCenter({ ...args, droppableContainers: columns });
  const hits = pointerWithin(args);
  if (args.active.data.current?.kind === "column")
    return hits.filter(
      (hit) => hit.data?.droppableContainer.data.current?.kind === "column",
    );
  return hits.sort(
    (a, b) =>
      Number(a.data?.droppableContainer.data.current?.kind === "column") -
      Number(b.data?.droppableContainer.data.current?.kind === "column"),
  );
};

const shortDate = new Intl.DateTimeFormat(locale, {
  day: "numeric",
  month: "short",
});
const time = new Intl.DateTimeFormat(locale, {
  hour: "2-digit",
  minute: "2-digit",
});
// Decode only visible detailed cards. Never store a second copy of the note.
function NotePreview({
  item,
  documents,
}: {
  item: Item;
  documents: TaskRepositories["documents"];
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [text, setText] = useState("");
  useEffect(() => {
    let stop: (() => void) | undefined;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) {
        stop?.();
        stop = undefined;
        return;
      }
      if (stop) return;
      stop = documents.subscribe(
        item.id,
        (state) => {
          if (!state) return;
          const doc = new Y.Doc();
          try {
            Y.applyUpdate(doc, state);
            const parts: string[] = [];
            for (const node of doc
              .getXmlFragment("default")
              .createTreeWalker(() => true)) {
              if (node instanceof Y.XmlText) {
                for (const part of node.toDelta())
                  if (typeof part.insert === "string") parts.push(part.insert);
                if (parts.join(" ").length >= 160) break;
              }
            }
            setText(parts.join(" ").trim().slice(0, 160));
          } finally {
            doc.destroy();
          }
        },
        () => setText(""),
      );
    });
    observer.observe(ref.current!);
    return () => {
      observer.disconnect();
      stop?.();
    };
  }, [documents, item.id]);
  return (
    <span
      ref={ref}
      className={
        "text-xs wrap-anywhere text-muted " +
        (text || item.notes ? "line-clamp-3" : "absolute size-px")
      }
    >
      {text || item.notes || " "}
    </span>
  );
}
function Card({
  item,
  column,
  project,
  now,
  snapshot,
  source,
  hideTags,
  documents,
  open,
  options,
  settings,
  manual,
}: {
  item: Item;
  column: BoardColumn;
  project?: Project;
  now: number;
  snapshot: TaskSnapshot;
  source?: TaskSource;
  hideTags: boolean;
  documents: TaskRepositories["documents"];
  open: () => void;
  options: () => void;
  settings: Settings;
  manual: boolean;
}) {
  const drag = useDraggable({
    id: item.id,
    data: { kind: "task", column: column.id, title: item.title },
  });
  const drop = useDroppable({
    id: "target/" + item.id,
    data: {
      kind: "task",
      column: column.id,
      id: item.id,
      label: columnName(column),
    },
    disabled: !manual || !!column.sort,
  });
  const date = item.due ?? item.start;
  const minutes = taskDuration(item, "estimatedMinutes");
  const spent = taskDuration(item, "spentMinutes");
  const details = settings.density === "detailed";
  const compact = settings.density === "compact";
  const target = drop.isOver && !drag.isDragging;
  const rect = drop.rect.current;
  const moving = drop.active?.rect.current.translated;
  const below =
    rect &&
    moving &&
    moving.top + moving.height / 2 > rect.top + rect.height / 2;
  return (
    <li
      ref={drop.setNodeRef}
      className={target ? (below ? "board-after" : "board-before") : ""}
    >
      <div
        ref={drag.setNodeRef}
        data-task-shortcut={drag.isDragging ? undefined : item.id}
        className={"board-card " + (drag.isDragging ? "opacity-40" : "")}
      >
        <button
          type="button"
          ref={drag.setActivatorNodeRef}
          className="board-card-body"
          {...drag.attributes}
          {...drag.listeners}
          onKeyDown={(event) => {
            // Enter opens the task. Space picks it up for keyboard dragging.
            if (event.key !== "Enter") drag.listeners?.onKeyDown?.(event);
          }}
          onClick={open}
        >
          {source && (
            <span className="text-xs font-semibold wrap-anywhere text-accent-ink">
              {source.space.name}
            </span>
          )}
          {!hideTags && (
            <Tags
              tags={snapshot.tags}
              ids={item.tagIds}
              dots={settings.dots || compact}
            />
          )}
          <span className="flex items-start gap-1.5">
            <span
              className={
                "min-w-0 flex-1 text-sm font-semibold wrap-anywhere " +
                (item.status === "done" ? "text-muted line-through" : "")
              }
            >
              {item.title}
            </span>
            <TaskStatusIcon item={item} now={now} />
          </span>
          {project && (
            <span className="flex items-center gap-1.5 text-xs text-muted">
              <span
                className="project-dot"
                style={{ backgroundColor: project.color }}
              />
              <span className="min-w-0 wrap-anywhere">{project.name}</span>
            </span>
          )}
          {details && (
            <NotePreview
              item={source?.item ?? item}
              documents={source?.space.repositories.documents ?? documents}
            />
          )}
          {(!compact || date) && (
            <span className="board-card-meta">
              {date && (
                <span className={isOverdue(item, now) ? "text-danger" : ""}>
                  <InterfaceIcon name="calendar" className="size-3.5" />
                  {shortDate.format(new Date(date))}
                  {!item.allDay && " · " + time.format(new Date(date))}
                </span>
              )}
              {!compact && minutes !== undefined && (
                <span>
                  <InterfaceIcon name="clock" className="size-3.5" />
                  {minutes} min
                </span>
              )}
              {details && spent !== undefined && (
                <span>
                  {msg("Spent ·")} {spent} min
                </span>
              )}
              {!compact && item.recurrence && (
                <span>
                  <InterfaceIcon name="reset" className="size-3.5" />
                  {msg("Recurring")}
                </span>
              )}
            </span>
          )}
        </button>
        <button
          type="button"
          aria-label={msg("Options for ") + item.title}
          className="board-icon absolute top-1 right-1"
          onClick={options}
        >
          <InterfaceIcon name="more" className="size-5 stroke-[3]" />
        </button>
      </div>
    </li>
  );
}

function Column({
  column,
  count,
  total,
  closed,
  single,
  toggle,
  edit,
  children,
}: {
  column: BoardColumn;
  count: number;
  total: number;
  closed: boolean;
  single: boolean;
  toggle: () => void;
  edit?: () => void;
  children: ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: "lane/" + column.id,
    data: { kind: "column", column: column.id, label: columnName(column) },
  });
  const drag = useDraggable({
    id: "column/" + column.id,
    data: { kind: "column", column: column.id, title: columnName(column) },
    disabled: single || !edit,
  });
  const exceeded = column.limit && total > column.limit;
  return (
    <section
      ref={setNodeRef}
      className={
        "board-column " +
        (closed ? "is-closed " : "") +
        (isOver ? "is-over " : "") +
        (drag.isDragging ? "opacity-50" : "")
      }
      aria-label={columnName(column)}
      data-column={column.id}
    >
      <div className="board-column-head" ref={drag.setNodeRef}>
        {!closed && !single && edit && (
          <button
            type="button"
            ref={drag.setActivatorNodeRef}
            className="board-icon touch-none cursor-grab active:cursor-grabbing"
            {...drag.attributes}
            {...drag.listeners}
            aria-label={msg("Move column ") + columnName(column)}
          >
            <InterfaceIcon name="grip" className="size-4 stroke-[3]" />
          </button>
        )}
        <h3 className="min-w-0 flex-1">
          <button
            type="button"
            className="board-heading"
            disabled={single && !edit}
            onClick={single ? edit : toggle}
            aria-expanded={single ? undefined : !closed}
            aria-label={
              (single
                ? msg("Configure ")
                : closed
                  ? msg("Expand ")
                  : msg("Collapse ")) + columnName(column)
            }
          >
            <ColumnIcon column={column} />
            <span className="min-w-0 wrap-anywhere">{columnName(column)}</span>
            <span
              className={
                "task-count shrink-0 " +
                (exceeded ? "bg-danger/10 text-danger" : "")
              }
              title={
                exceeded
                  ? msg("Limit exceeded · ") + total + msg(" tasks")
                  : total + msg(" tasks")
              }
            >
              {count}
              {column.limit ? " / " + column.limit : ""}
            </span>
            {!single && (
              <InterfaceIcon
                name="chevron"
                className={
                  "size-3.5 shrink-0 text-muted " + (closed ? "-rotate-90" : "")
                }
              />
            )}
          </button>
        </h3>
        {!closed && edit && (
          <button
            type="button"
            aria-label={msg("Column options ") + columnName(column)}
            onClick={edit}
            className="board-icon"
          >
            <InterfaceIcon name="more" className="size-5 stroke-[3]" />
          </button>
        )}
      </div>
      {!closed && children}
    </section>
  );
}

function QuickCard({
  column,
  captureSpaceName,
  create,
}: {
  column: BoardColumn;
  captureSpaceName?: string;
  create: (title: string) => Promise<boolean>;
}) {
  const [title, setTitle] = useState<string>();
  const [busy, setBusy] = useState(false);
  if (title === undefined)
    return (
      <button
        type="button"
        className="nav-link flex w-full items-center gap-2 text-sm"
        onClick={() => setTitle("")}
      >
        <InterfaceIcon name="plus" />
        {msg("Add task")}
      </button>
    );
  return (
    <form
      className="grid gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!title.trim() || busy) return;
        setBusy(true);
        if (await create(title)) setTitle(undefined);
        setBusy(false);
      }}
    >
      {captureSpaceName && (
        <span className="text-xs font-medium wrap-anywhere text-accent-ink">
          {msg("Create in")} {captureSpaceName}
        </span>
      )}
      <input
        autoFocus
        className="field min-w-0"
        aria-label={msg("New task in ") + columnName(column)}
        placeholder={msg("Task title")}
        required
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") setTitle(undefined);
        }}
      />
      <div className="flex gap-2">
        <Button disabled={busy || !title.trim()}>{msg("Add")}</Button>
        <button
          type="button"
          className="nav-link"
          onClick={() => setTitle(undefined)}
        >
          {msg("Cancel")}
        </button>
      </div>
    </form>
  );
}

export function Board({
  items,
  snapshot,
  projectId,
  projects,
  now,
  open,
  repositories,
  overview,
  captureSpaceName,
  hideTags,
  moveWorkspace,
  preferenceKey,
  quickCapture,
  manual,
  write,
  remove,
  duplicate,
  create,
  expanded = false,
}: {
  items: Item[];
  snapshot: TaskSnapshot;
  projectId?: Id;
  projects: ReadonlyMap<Id, Project>;
  now: number;
  open: (id: Id, edit?: boolean) => void;
  repositories: TaskRepositories;
  overview?: Overview;
  captureSpaceName?: string;
  hideTags: boolean;
  moveWorkspace?: (id: Id) => void;
  preferenceKey: string;
  quickCapture?: ReactNode;
  manual: boolean;
  write: (fn: () => Promise<unknown>, message: string) => Promise<boolean>;
  remove: (item: Item) => void;
  duplicate: (id: Id) => void;
  create: (title: string, columnId: Id) => Promise<void>;
  expanded?: boolean;
}) {
  const key = "organify.board." + preferenceKey;
  const [prefs, setPrefs] = useState(() => preferences(key));
  function change(patch: Partial<Settings>) {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      /* Still works in memory. */
    }
  }
  const container = useRef<HTMLDivElement>(null);
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) =>
      setNarrow(entry.contentRect.width < 640),
    );
    observer.observe(container.current!);
    return () => observer.disconnect();
  }, []);
  const single = narrow && prefs.single;
  const reveal = useRef<Id>(null);
  useEffect(() => {
    if (!reveal.current) return;
    const lane = Array.from(
      container.current?.querySelectorAll<HTMLElement>("[data-column]") ?? [],
    ).find((el) => el.dataset.column === reveal.current);
    if (lane) {
      lane.scrollIntoView({ block: "nearest", inline: "nearest" });
      reveal.current = null;
    }
  }, [snapshot.boards, prefs.focus]);
  const [editing, setEditing] = useState<Id>();
  const [options, setOptions] = useState(false);
  const [action, setAction] = useState<Id>();
  const [dragging, setDragging] = useState<string>();
  const start = useRef<{ x: number; y: number }>(null);
  const columns = boardColumns(snapshot, projectId);
  const visible = columns.filter((c) => !c.archived);
  const selected = visible.find((c) => c.id === prefs.focus) ?? visible[0];
  const index = visible.indexOf(selected);
  const store = repositories.board;
  const current = items.find((t) => t.id === action);
  const source = current && overview?.tasks.get(current.id);
  const target = source?.space.repositories ?? repositories;
  const grouped = new Map(visible.map((c) => [c.id, [] as Item[]]));
  const totals = new Map<Id, number>();
  for (const t of snapshot.items) {
    if (projectId && t.projectId !== projectId) continue;
    const id = taskColumn(t, columns, projectId);
    totals.set(id, (totals.get(id) ?? 0) + 1);
  }
  for (const t of items)
    grouped.get(taskColumn(t, columns, projectId))?.push(t);
  const coordinateGetter: KeyboardCoordinateGetter = (
    e,
    { context, currentCoordinates },
  ) => {
    const dir =
      e.code === "ArrowLeft" || e.code === "ArrowUp"
        ? -1
        : e.code === "ArrowRight" || e.code === "ArrowDown"
          ? 1
          : 0;
    if (!dir) return;
    e.preventDefault();
    const id =
      context.over?.data.current?.column ??
      context.active?.data.current?.column;
    const next = visible[visible.findIndex((c) => c.id === id) + dir];
    const target = next && context.droppableRects.get("lane/" + next.id);
    const rect = context.collisionRect;
    if (!target || !rect) return;
    return {
      x:
        currentCoordinates.x +
        target.left +
        (target.width - rect.width) / 2 -
        rect.left,
      y:
        currentCoordinates.y +
        target.top +
        (target.height - rect.height) / 2 -
        rect.top,
    };
  };
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 250, tolerance: 7 },
    }),
    useSensor(KeyboardSensor, { coordinateGetter }),
  );
  function place(id: Id, to: Id, relative?: { id: Id; after: boolean }) {
    return write(() => {
      if (!overview) return store.place(id, projectId, to, relative);
      const origin = overview.tasks.get(id);
      const column = visible.find((c) => c.id === to);
      if (!origin || !column)
        throw new Error(msg("Task or column no longer available."));
      return origin.space.repositories.items.move(
        origin.item.id,
        column.status,
      );
    }, msg("Task moved."));
  }
  function finish({ active, over }: DragEndEvent) {
    setDragging(undefined);
    const to = over?.data.current?.column;
    if (!over || !to) return;
    if (active.data.current?.kind === "column") {
      const from = columns.find((c) => c.id === active.data.current?.column);
      if (from && to !== from.id)
        void write(
          () =>
            store.saveColumn(
              projectId,
              from,
              columns.findIndex((c) => c.id === to),
            ),
          msg("Column moved."),
        );
      return;
    }
    const rect = active.rect.current.translated;
    const anchor = over.data.current?.id;
    if (anchor === active.id) return;
    void place(
      String(active.id),
      to,
      anchor && rect
        ? {
            id: anchor,
            after:
              rect.top + rect.height / 2 > over.rect.top + over.rect.height / 2,
          }
        : undefined,
    );
  }
  function step(delta: number) {
    const c = visible[index + delta];
    if (c) change({ focus: c.id });
  }
  const editColumn = columns.find((c) => c.id === editing);
  return (
    <div
      ref={container}
      className={"organify-board " + (expanded ? "min-h-full" : "")}
      data-density={prefs.density}
      data-mobile={narrow}
      data-single={single}
    >
      <div className="board-tools mb-3 flex flex-wrap items-center justify-between gap-2">
        {quickCapture}
        <button
          type="button"
          className="topbar-button gap-1.5 px-3"
          onClick={() => setOptions(true)}
        >
          <InterfaceIcon name="settings" />
          {msg("View")}
        </button>
        {overview ? (
          <span className="text-xs text-muted">{msg("Grouped by status")}</span>
        ) : (
          <Button
            type="button"
            className="gap-1.5 px-3 text-xs"
            onClick={() => setEditing("new")}
          >
            <InterfaceIcon name="plus" />
            {msg("Add column")}
          </Button>
        )}
      </div>
      {single && (
        <div className="mb-2 flex items-center justify-between gap-2">
          <button
            className="board-icon"
            disabled={!index}
            aria-label={msg("Previous column")}
            onClick={() => step(-1)}
          >
            <InterfaceIcon name="chevron" className="size-4 rotate-90" />
          </button>
          <select
            aria-label={msg("Visible column")}
            className="field min-w-0 flex-1"
            value={selected.id}
            onChange={(e) => change({ focus: e.target.value })}
          >
            {visible.map((c) => (
              <option key={c.id} value={c.id}>
                {columnName(c)} · {grouped.get(c.id)?.length}
              </option>
            ))}
          </select>
          <button
            className="board-icon"
            disabled={index === visible.length - 1}
            aria-label={msg("Next column")}
            onClick={() => step(1)}
          >
            <InterfaceIcon name="chevron" className="size-4 -rotate-90" />
          </button>
        </div>
      )}
      <DndContext
        sensors={sensors}
        collisionDetection={collision}
        accessibility={{
          announcements: {
            onDragStart: ({ active }) =>
              msg("Moving ") + active.data.current?.title,
            onDragOver: ({ over }) =>
              over
                ? msg("Destination, ") + over.data.current?.label
                : msg("Outside board"),
            onDragEnd: ({ over }) =>
              over
                ? msg("Dropped in ") + over.data.current?.label
                : msg("Move canceled"),
            onDragCancel: () => msg("Move canceled"),
          },
          screenReaderInstructions: {
            draggable: msg(
              "Press Space to pick up. Use arrow keys to change columns. Press Space to drop or Escape to cancel.",
            ),
          },
        }}
        onDragStart={(e) => {
          start.current = null;
          setDragging(e.active.data.current?.title);
        }}
        onDragCancel={() => setDragging(undefined)}
        onDragEnd={finish}
      >
        <div
          className="board-lanes"
          onTouchStart={(e) => {
            if (
              single &&
              !(e.target as Element).closest(
                "button.board-icon,input,select",
              ) &&
              e.touches.length === 1
            )
              start.current = {
                x: e.touches[0].clientX,
                y: e.touches[0].clientY,
              };
          }}
          onTouchCancel={() => {
            start.current = null;
          }}
          onTouchEnd={(e) => {
            const origin = start.current;
            start.current = null;
            if (!origin || !single || dragging) return;
            const dx = e.changedTouches[0].clientX - origin.x,
              dy = e.changedTouches[0].clientY - origin.y;
            if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.6)
              step(dx < 0 ? 1 : -1);
          }}
        >
          {(single ? [selected] : visible).map((column) => {
            const list = grouped.get(column.id)!;
            const closed = !single && prefs.closed.includes(column.id);
            const ordered = column.sort
              ? sortTasks(list, column.sort, false)
              : list;
            return (
              <Column
                key={column.id}
                column={column}
                closed={closed}
                single={single}
                count={list.length}
                total={totals.get(column.id) ?? 0}
                toggle={() =>
                  change({
                    closed: closed
                      ? prefs.closed.filter((id) => id !== column.id)
                      : [...prefs.closed, column.id],
                  })
                }
                edit={overview ? undefined : () => setEditing(column.id)}
              >
                <ul className="grid gap-2">
                  {ordered.map((item) => (
                    <Card
                      key={item.id}
                      item={item}
                      column={column}
                      snapshot={snapshot}
                      source={overview?.tasks.get(item.id)}
                      hideTags={hideTags}
                      documents={repositories.documents}
                      project={
                        !projectId && item.projectId
                          ? projects.get(item.projectId)
                          : undefined
                      }
                      now={now}
                      open={() => open(item.id)}
                      options={() => setAction(item.id)}
                      settings={prefs}
                      manual={manual && !overview}
                    />
                  ))}
                </ul>
                {!list.length && (
                  <p className="px-2 py-1 text-xs text-muted">
                    {totals.get(column.id)
                      ? msg("No matches")
                      : msg("No tasks")}
                  </p>
                )}
                <QuickCard
                  captureSpaceName={captureSpaceName}
                  column={column}
                  create={(title) =>
                    write(() => create(title, column.id), msg("Task created."))
                  }
                />
              </Column>
            );
          })}
        </div>
        <DragOverlay dropAnimation={null}>
          {dragging && (
            <div className="rounded-lg border border-primary bg-paper p-3 text-sm font-semibold wrap-anywhere shadow-lg">
              {dragging}
            </div>
          )}
        </DragOverlay>
      </DndContext>
      {options && (
        <BoardDialog title={msg("Board view")} close={() => setOptions(false)}>
          <div className="grid gap-4 text-sm">
            <label className="grid gap-1">
              {msg("On mobile")}
              <select
                className="field"
                value={prefs.single ? "single" : "list"}
                onChange={(e) =>
                  change({ single: e.target.value === "single" })
                }
              >
                <option value="list">{msg("Collapsible columns")}</option>
                <option value="single">{msg("One column per screen")}</option>
              </select>
            </label>
            <label className="grid gap-1">
              {msg("Cards")}
              <select
                className="field"
                value={prefs.density}
                onChange={(e) =>
                  change({ density: e.target.value as Settings["density"] })
                }
              >
                <option value="compact">{msg("Compact")}</option>
                <option value="normal">{msg("Normal")}</option>
                <option value="detailed">{msg("Detailed")}</option>
              </select>
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                disabled={hideTags}
                checked={prefs.dots}
                onChange={(e) => change({ dots: e.target.checked })}
              />
              {msg("Show label colors only")}
            </label>
            {!single && (
              <div className="flex flex-wrap gap-2">
                <button
                  className="nav-link"
                  onClick={() => change({ closed: [] })}
                >
                  {msg("Expand all")}
                </button>
                <button
                  className="nav-link"
                  onClick={() => change({ closed: visible.map((c) => c.id) })}
                >
                  {msg("Collapse all")}
                </button>
              </div>
            )}
            {columns.some((c) => c.archived) && (
              <div className="grid gap-1">
                <span className="font-semibold">{msg("Archived columns")}</span>
                {columns
                  .filter((c) => c.archived)
                  .map((c) => (
                    <button
                      key={c.id}
                      className="nav-link flex items-center gap-2"
                      onClick={() => {
                        setOptions(false);
                        setEditing(c.id);
                      }}
                    >
                      <ColumnIcon column={c} />
                      {columnName(c)}
                    </button>
                  ))}
              </div>
            )}
            <Button
              className="justify-self-end"
              onClick={() => setOptions(false)}
            >
              {msg("Ready")}
            </Button>
          </div>
        </BoardDialog>
      )}
      {editing && (editing === "new" || editColumn) && (
        <ColumnEditor
          store={store}
          projectId={projectId}
          column={editColumn}
          columns={columns}
          close={() => setEditing(undefined)}
          saved={(id) => {
            reveal.current = id;
            change({ focus: id, closed: prefs.closed.filter((c) => c !== id) });
          }}
        />
      )}
      {current && (
        <CardActions
          item={source?.item ?? current}
          moveWorkspace={moveWorkspace && (() => moveWorkspace(current.id))}
          tags={source?.space.snapshot.tags ?? snapshot.tags}
          store={target.board}
          current={taskColumn(current, columns, projectId)}
          columns={visible}
          close={() => setAction(undefined)}
          update={(to, tagIds) =>
            !to && !tagIds
              ? Promise.resolve(true)
              : write(
                  () =>
                    to
                      ? target.board.place(
                          source?.item.id ?? current.id,
                          projectId,
                          to,
                          undefined,
                          tagIds,
                        )
                      : target.items.update(source?.item.id ?? current.id, {
                          tagIds,
                        }),
                  to ? msg("Task moved.") : msg("Labels updated."),
                )
          }
          edit={() => open(current.id, true)}
          duplicate={() => duplicate(current.id)}
          remove={() => remove(current)}
        />
      )}
    </div>
  );
}
