import { msg } from "./i18n";
import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  closestCenter,
  DndContext,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { CloseDialogButton } from "./app-overlays";
import { InterfaceIcon } from "./interface-icon";
import { moveById } from "./sidebar-projects";

type Entry<Id extends string = string> = {
  id: Id;
  checkbox?: boolean;
  name: string;
  color?: string;
  projects?: ReactNode;
};

function OrderRow({
  entry,
  index,
  total,
  hidden,
  toggle,
  move,
}: {
  entry: Entry;
  index: number;
  total: number;
  hidden: boolean;
  toggle: () => void;
  move: (offset: number) => void;
}) {
  const { id, name, color, projects } = entry;
  const [expanded, setExpanded] = useState(false);
  const {
    setNodeRef: dragRef,
    setActivatorNodeRef,
    attributes,
    listeners,
    transform,
    isDragging,
  } = useDraggable({ id });
  const { setNodeRef: dropRef, isOver } = useDroppable({ id });
  const visibilityLabel = `${hidden ? msg("Show") : msg("Hide")} ${projects ? msg("workspace") : msg("project")} ${name}`;
  return (
    <li
      ref={(node) => {
        dragRef(node);
        dropRef(node);
      }}
      className={`relative min-w-0 rounded-lg border bg-paper ${isDragging ? "z-10 opacity-80 shadow-lg" : ""} ${isOver ? "border-primary" : "border-line"}`}
      style={{
        transform: transform
          ? `translate3d(${transform.x}px, ${transform.y}px, 0)`
          : undefined,
      }}
    >
      <div
        className={`flex min-w-0 items-center gap-1 p-1 sm:gap-2 sm:p-2 ${hidden ? "text-muted" : ""}`}
      >
        <button
          ref={setActivatorNodeRef}
          {...attributes}
          {...listeners}
          type="button"
          className="nav-link grid size-9 shrink-0 touch-none cursor-grab place-items-center p-0 active:cursor-grabbing"
          aria-label={msg("Drag {0}", name)}
          title={msg("Drag to reorder")}
        >
          <InterfaceIcon name="grip" className="size-5 [stroke-width:3]" />
        </button>
        <span
          aria-hidden="true"
          className="hidden w-5 shrink-0 text-center text-xs tabular-nums text-muted sm:block"
        >
          {index + 1}
        </span>
        {entry.checkbox ? (
          <label className="flex min-h-9 min-w-0 flex-1 cursor-pointer items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="size-4 shrink-0 accent-primary"
              checked={!hidden}
              onChange={toggle}
            />
            <span className="min-w-0 wrap-anywhere">{name}</span>
          </label>
        ) : projects ? (
          <button
            type="button"
            className="flex min-h-9 min-w-0 flex-1 items-center gap-1.5 rounded-md text-left text-sm font-semibold hover:text-accent-ink"
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
          >
            <InterfaceIcon
              name="chevron"
              className={`size-4 shrink-0 ${expanded ? "" : "-rotate-90"}`}
            />
            <span className="min-w-0 wrap-anywhere">{name}</span>
          </button>
        ) : (
          <>
            <span
              aria-hidden="true"
              className="project-dot shrink-0"
              style={{ backgroundColor: color }}
            />
            <span className="min-w-0 flex-1 wrap-anywhere text-sm">{name}</span>
          </>
        )}
        {!entry.checkbox && (
          <button
            type="button"
            className={`nav-link grid size-9 shrink-0 place-items-center p-0 ${hidden ? "bg-panel text-muted" : "text-accent-ink"}`}
            title={visibilityLabel}
            aria-label={visibilityLabel}
            onClick={toggle}
          >
            <InterfaceIcon
              name={hidden ? "eyeOff" : "eye"}
              className="size-[1.125rem]"
            />
          </button>
        )}
        <button
          type="button"
          className="nav-link grid size-9 shrink-0 place-items-center p-0 disabled:opacity-30"
          disabled={index === 0}
          aria-label={msg("Move {0} up", name)}
          onClick={() => move(-1)}
        >
          <InterfaceIcon name="up" />
        </button>
        <button
          type="button"
          className="nav-link grid size-9 shrink-0 place-items-center p-0 disabled:opacity-30"
          disabled={index === total - 1}
          aria-label={msg("Move {0} down", name)}
          onClick={() => move(1)}
        >
          <InterfaceIcon name="down" />
        </button>
      </div>
      {expanded && projects && (
        <div className="rounded-b-lg border-t border-line bg-panel p-1.5 sm:p-3">
          {projects}
        </div>
      )}
    </li>
  );
}

export function OrderList<Id extends string>({
  entries,
  label,
  hidden,
  reorder,
  toggle,
}: {
  entries: Entry<Id>[];
  label: string;
  hidden: string[];
  reorder: (ids: Id[]) => void;
  toggle: (id: Id) => void;
}) {
  const [announcement, setAnnouncement] = useState("");
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
  );
  function move(id: string, targetId: string) {
    const next = moveById(entries, id, targetId);
    if (next === entries) return;
    reorder(next.map(({ id }) => id));
    const position = next.findIndex((entry) => entry.id === id);
    setAnnouncement(
      msg(
        "{0} in position {1} of {2}.",
        next[position].name,
        position + 1,
        next.length,
      ),
    );
  }
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      accessibility={{
        screenReaderInstructions: {
          draggable: msg(
            "Use the Move up and Move down buttons to reorder with the keyboard.",
          ),
        },
      }}
      onDragEnd={({ active, over }) => {
        if (over) move(String(active.id), String(over.id));
      }}
    >
      <ol aria-label={label} className="grid min-w-0 gap-2">
        {entries.map((entry, index) => (
          <OrderRow
            key={entry.id}
            entry={entry}
            index={index}
            total={entries.length}
            hidden={hidden.includes(entry.id)}
            toggle={() => toggle(entry.id)}
            move={(offset) => {
              const target = entries[index + offset];
              if (target) move(entry.id, target.id);
            }}
          />
        ))}
      </ol>
      <p role="status" className="sr-only">
        {announcement}
      </p>
    </DndContext>
  );
}

export function OrderDialog({
  title,
  description,
  save,
  close,
  children,
}: {
  title: string;
  description: string;
  save: () => void;
  close: () => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [error, setError] = useState("");
  useLayoutEffect(() => {
    const modal = dialog.current;
    modal?.showModal();
    return () => modal?.close();
  }, []);
  return (
    <Dialog
      ref={dialog}
      aria-labelledby={titleId}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[min(36rem,calc(100%-2rem))] overflow-y-auto rounded-xl border border-line bg-paper p-4 text-foreground shadow-xl backdrop:bg-black/35 sm:p-5"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 id={titleId} className="text-lg font-semibold">
          {title}
        </h2>
        <CloseDialogButton onClick={close} />
      </div>
      <p className="mb-4 text-sm text-muted">{description}</p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          try {
            save();
            close();
          } catch (cause) {
            setError(
              cause instanceof Error
                ? cause.message
                : msg("Could not save your changes."),
            );
          }
        }}
      >
        {children}
        {error && (
          <p role="alert" className="mt-3 text-sm text-danger">
            {error}
          </p>
        )}
        <div className="mt-4 flex justify-end gap-2">
          <Button
            type="button"
            className="border border-line bg-paper text-foreground hover:bg-panel"
            onClick={close}
          >
            {msg("Cancel")}
          </Button>
          <Button type="submit">{msg("Save changes")}</Button>
        </div>
      </form>
    </Dialog>
  );
}
