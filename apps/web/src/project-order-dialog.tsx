import { useId, useLayoutEffect, useRef, useState } from "react";
import {
  closestCenter,
  DndContext,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import type { Project } from "@organify/core";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { CloseDialogButton } from "./app-overlays";
import { InterfaceIcon } from "./interface-icon";
import { moveProject, orderProjects } from "./sidebar-projects";

function ProjectOrderRow({
  project,
  index,
  total,
  disabled,
  move,
}: {
  project: Project;
  index: number;
  total: number;
  disabled: boolean;
  move: (offset: number) => void;
}) {
  const {
    setNodeRef: dragRef,
    setActivatorNodeRef,
    attributes,
    listeners,
    transform,
    isDragging,
  } = useDraggable({ id: project.id, disabled });
  const { setNodeRef: dropRef, isOver } = useDroppable({
    id: project.id,
    disabled,
  });
  return (
    <li
      ref={(node) => {
        dragRef(node);
        dropRef(node);
      }}
      className={`relative flex min-w-0 items-center gap-2 rounded-lg border bg-paper p-2 ${isDragging ? "z-10 opacity-80 shadow-lg" : ""} ${isOver ? "border-primary" : "border-line"}`}
      style={{
        transform: transform
          ? `translate3d(${transform.x}px, ${transform.y}px, 0)`
          : undefined,
      }}
    >
      <button
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        type="button"
        className="nav-link grid size-9 shrink-0 touch-none cursor-grab place-items-center p-0 active:cursor-grabbing"
        aria-label={`Arrastrar ${project.name}`}
        title="Arrastra para reordenar"
        disabled={disabled}
      >
        <InterfaceIcon name="menu" />
      </button>
      <span
        aria-hidden="true"
        className="w-5 shrink-0 text-center text-xs tabular-nums text-muted"
      >
        {index + 1}
      </span>
      <span
        aria-hidden="true"
        className="project-dot shrink-0"
        style={{ backgroundColor: project.color }}
      />
      <span className="min-w-0 flex-1 break-words text-sm">{project.name}</span>
      <div className="flex shrink-0 gap-1">
        <button
          type="button"
          className="nav-link grid size-9 place-items-center p-0 disabled:opacity-30"
          disabled={disabled || index === 0}
          aria-label={`Subir ${project.name}`}
          onClick={() => move(-1)}
        >
          <InterfaceIcon name="up" />
        </button>
        <button
          type="button"
          className="nav-link grid size-9 place-items-center p-0 disabled:opacity-30"
          disabled={disabled || index === total - 1}
          aria-label={`Bajar ${project.name}`}
          onClick={() => move(1)}
        >
          <InterfaceIcon name="down" />
        </button>
      </div>
    </li>
  );
}

export function ProjectOrderDialog({
  projects,
  save,
  close,
}: {
  projects: Project[];
  save: (ids: string[]) => void;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [ids, setIds] = useState(() => projects.map(({ id }) => id));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [announcement, setAnnouncement] = useState("");
  const ordered = orderProjects(projects, ids);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
  );
  useLayoutEffect(() => {
    const modal = dialog.current;
    modal?.showModal();
    return () => modal?.close();
  }, []);
  function move(id: string, targetId: string) {
    if (saving || id === targetId) return;
    const next = moveProject(ordered, id, targetId);
    setIds(next.map(({ id }) => id));
    const position = next.findIndex((project) => project.id === id);
    if (position >= 0)
      setAnnouncement(
        `${next[position].name}: posición ${position + 1} de ${next.length}.`,
      );
  }
  return (
    <Dialog
      ref={dialog}
      aria-labelledby={titleId}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[min(34rem,calc(100%-2rem))] overflow-y-auto rounded-xl border border-line bg-paper p-4 text-foreground shadow-xl backdrop:bg-black/35 sm:p-5"
      onCancel={(event) => {
        event.preventDefault();
        if (!saving) close();
      }}
    >
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 id={titleId} className="text-lg font-semibold">
          Reordenar proyectos
        </h2>
        <CloseDialogButton onClick={close} disabled={saving} />
      </div>
      <p className="mb-4 text-sm text-muted">
        Arrastra un proyecto o usa las flechas para cambiar su posición. Este
        orden se aplica a la barra lateral y a Inicio en este dispositivo.
      </p>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        accessibility={{
          screenReaderInstructions: {
            draggable:
              "Para reordenar con el teclado, utiliza los botones Subir y Bajar de cada proyecto.",
          },
        }}
        onDragEnd={({ active, over }) => {
          if (over) move(String(active.id), String(over.id));
        }}
      >
        <ol
          aria-label="Orden de los proyectos"
          className="grid max-h-[55dvh] min-w-0 gap-2 overflow-y-auto p-1"
        >
          {ordered.map((project, index) => (
            <ProjectOrderRow
              key={project.id}
              project={project}
              index={index}
              total={ordered.length}
              disabled={saving}
              move={(offset) => {
                const target = ordered[index + offset];
                if (target) move(project.id, target.id);
              }}
            />
          ))}
        </ol>
      </DndContext>
      <p role="status" className="sr-only">
        {announcement}
      </p>
      {error && (
        <p role="alert" className="mt-3 text-sm text-danger">
          {error}
        </p>
      )}
      <div className="mt-4 flex justify-end gap-2">
        <Button
          type="button"
          className="border border-line bg-paper text-foreground hover:bg-panel"
          disabled={saving}
          onClick={close}
        >
          Cancelar
        </Button>
        <Button
          type="button"
          disabled={saving}
          onClick={() => {
            setSaving(true);
            setError("");
            try {
              save(ordered.map(({ id }) => id));
              close();
            } catch (cause) {
              setError(
                cause instanceof Error
                  ? cause.message
                  : "No se pudo guardar el orden.",
              );
              setSaving(false);
            }
          }}
        >
          {saving ? "Guardando…" : "Guardar orden"}
        </Button>
      </div>
    </Dialog>
  );
}
