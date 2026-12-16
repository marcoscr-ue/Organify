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

const iconNames = {
  dot: "Punto",
  clock: "Reloj",
  inbox: "Bandeja",
  flame: "Llama",
  check: "Hecha",
  calendar: "Calendario",
  sparkles: "Ideas",
  brush: "Diseño",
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
    column ?? {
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
          { ...draft, id: column?.id },
          position,
        );
        if (!draft.archived && (!column || column.archived)) saved(id);
      }
      close();
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "No se pudo guardar la columna.",
      );
      setBusy(false);
    }
  }
  return (
    <BoardDialog
      title={
        removing
          ? "Eliminar columna"
          : column
            ? "Editar columna"
            : "Nueva columna"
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
            <p>Las tareas de «{column?.name}» se conservarán.</p>
            <label className="grid gap-1">
              Trasladar a
              <select
                className="field"
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
              >
                {columns
                  .filter((c) => c !== column && !c.archived)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </select>
            </label>
          </>
        ) : (
          <>
            <div className="flex items-end gap-3">
              <label className="grid min-w-0 flex-1 gap-1">
                Nombre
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
                Color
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
                Estado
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
                Posición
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
                Orden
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
                  <option value="">Del tablero</option>
                  <option value="date">Fecha</option>
                  <option value="name">Nombre</option>
                </select>
              </label>
              <label className="grid gap-1">
                Límite de tareas
                <input
                  type="number"
                  className="field min-w-0"
                  min={1}
                  max={999}
                  placeholder="Sin límite"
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
                Archivar columna
              </label>
            )}
            <p className="text-xs text-muted">
              {draft.archived
                ? "Las tareas se mostrarán en su estado de origen hasta que restaures la columna."
                : column && column.status !== draft.status
                  ? "Al guardar se actualizará el estado de todas las tareas de la columna."
                  : standard
                    ? "Esta columna recoge las tareas de su estado sin columna personalizada."
                    : "Al mover una tarea aquí, su estado será «" +
                      statusLabels[draft.status] +
                      "» en todas las vistas."}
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
              Eliminar
            </button>
          )}
          <button
            type="button"
            className="nav-link"
            onClick={close}
            disabled={busy}
          >
            Cancelar
          </button>
          <Button
            type="submit"
            disabled={busy || (!removing && !draft.name.trim())}
          >
            {removing ? "Eliminar columna" : "Guardar"}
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
          Mover a
          <select
            className="field"
            value={dest ?? current}
            onChange={(e) => setDest(e.target.value)}
          >
            {columns.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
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
            Editar
          </button>
          <button
            className="nav-link flex items-center gap-2"
            onClick={() => {
              close();
              duplicate();
            }}
          >
            <InterfaceIcon name="copy" />
            Duplicar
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
              Mover a otro espacio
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
            Eliminar
          </button>
        </div>
        {failed && (
          <p role="alert" className="text-sm text-danger">
            No se pudo guardar. Revisa si la tarea y la columna siguen
            disponibles.
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button className="nav-link" disabled={busy} onClick={close}>
            Cancelar
          </button>
          <Button onClick={save} disabled={busy}>
            Guardar
          </Button>
        </div>
      </div>
    </BoardDialog>
  );
}
