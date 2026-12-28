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
  { id: "project", label: "Proyecto" },
  { id: "date", label: "Fecha" },
  { id: "status", label: "Estado" },
  { id: "tags", label: "Etiquetas" },
  { id: "delete", label: "Borrar" },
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
            "Para asignar un proyecto, las tareas marcadas deben pertenecer al mismo espacio.",
          );
        }
        await onAssignProject(projectId || undefined);
      } else if (action === "date") {
        if (dateMode === "shift") {
          if (!validShift) {
            throw new Error("Introduce un número entero mayor o igual que 1.");
          }
          await onMoveDate({
            mode: "shift",
            direction,
            amount: parsedAmount,
            unit,
          });
        } else if (dateMode === "fixed") {
          if (!fixedDate) {
            throw new Error("Elige una fecha válida.");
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
            "Para cambiar etiquetas, las tareas marcadas deben pertenecer al mismo espacio.",
          );
        }
        if (!selectedTags.length) {
          throw new Error("Selecciona al menos una etiqueta.");
        }
        await onChangeTags(tagMode, selectedTags);
      }
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "No se pudo aplicar la acción por lotes.",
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
      title="Limpieza de tareas por lotes"
      close={() => {
        if (!busy) close();
      }}
    >
      <div className="grid gap-4 text-sm">
        <section className="grid gap-2 rounded-lg border border-line bg-panel/40 p-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-semibold">Marcar por expresión regular</h3>
            <span className="text-xs text-muted">
              {pattern
                ? regexResult.error
                  ? "Regex inválida"
                  : `${regexResult.ids.length} ${regexResult.ids.length === 1 ? "coincidencia" : "coincidencias"}`
                : `${items.length} tareas`}
            </span>
          </div>
          <input
            className="field w-full"
            aria-label="Expresión regular para filtrar títulos"
            placeholder="Ej.: ^\[TEMP\] o reunión"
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
            Distinguir mayúsculas y minúsculas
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
              Añadir
            </button>
            <button
              type="button"
              className="topbar-button px-3 disabled:opacity-50"
              disabled={busy || !pattern || Boolean(regexResult.error)}
              onClick={() => onReplaceMarked(regexResult.ids)}
            >
              Reemplazar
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
              Desmarcar
            </button>
          </div>
        </section>

        <div className="flex items-center justify-between gap-2 rounded-lg bg-tint px-3 py-2 text-xs text-accent-ink">
          <span className="font-semibold">
            {markedItems.length}{" "}
            {markedItems.length === 1 ? "tarea marcada" : "tareas marcadas"}
            {mixedSpaces ? " (varios espacios)" : ""}
          </span>
          {markedItems.length > 0 && (
            <button
              type="button"
              className="font-medium underline-offset-2 hover:underline"
              disabled={busy}
              onClick={onClearMarked}
            >
              Limpiar selección
            </button>
          )}
        </div>

        <div
          role="tablist"
          aria-label="Acción por lotes"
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
                Las tareas marcadas pertenecen a varios espacios. Solo puedes
                dejarlas sin proyecto o seleccionar tareas de un único espacio.
              </p>
            ) : (
              <label className="grid gap-1">
                Asignar proyecto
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
                Sumar o restar
              </label>
              <label className="flex items-center gap-1.5">
                <input
                  type="radio"
                  name="batch-date-mode"
                  checked={dateMode === "fixed"}
                  onChange={() => setDateMode("fixed")}
                />
                Fecha fija
              </label>
              <label className="flex items-center gap-1.5">
                <input
                  type="radio"
                  name="batch-date-mode"
                  checked={dateMode === "clear"}
                  onChange={() => setDateMode("clear")}
                />
                Quitar fecha
              </label>
            </div>

            {dateMode === "shift" && (
              <div className="grid grid-cols-[1fr_5rem_1fr] gap-2">
                <select
                  className="field"
                  aria-label="Dirección del desplazamiento"
                  value={direction}
                  onChange={(e) =>
                    setDirection(e.target.value as "add" | "subtract")
                  }
                >
                  <option value="add">Sumar</option>
                  <option value="subtract">Restar</option>
                </select>
                <input
                  type="number"
                  min={1}
                  step={1}
                  className="field"
                  aria-label="Cantidad"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                />
                <select
                  className="field"
                  aria-label="Unidad"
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
                  Fecha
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
                  Todo el día
                </label>
                {!fixedAllDay && (
                  <label className="grid gap-1">
                    Hora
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
                    ? "tarea tiene fecha."
                    : "tareas tienen fecha."}{" "}
                  Se{" "}
                  {undatedCount === 1
                    ? "omitirá 1 tarea"
                    : `omitirán ${undatedCount} tareas`}{" "}
                  sin fecha.
                </p>
              )}
          </div>
        )}

        {action === "status" && (
          <label className="grid gap-1">
            Nuevo estado
            <StatusSelect value={status} onChange={setStatus} />
          </label>
        )}

        {action === "tags" && (
          <div className="grid gap-2">
            {mixedSpaces ? (
              <p className="text-xs text-muted">
                Las tareas marcadas pertenecen a varios espacios. Selecciona
                tareas de un único espacio para añadir o quitar etiquetas.
              </p>
            ) : !tags.length ? (
              <p className="text-xs text-muted">
                No hay etiquetas creadas en el tablero de este espacio.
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
                    Añadir etiquetas
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input
                      type="radio"
                      name="batch-tag-mode"
                      checked={tagMode === "remove"}
                      onChange={() => setTagMode("remove")}
                    />
                    Quitar etiquetas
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
            Se abrirá la confirmación antes de borrar las tareas marcadas
            (incluidas las ocultas por filtros).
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
            ¿Cómo funciona?
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="nav-link disabled:opacity-50"
              disabled={busy}
              onClick={close}
            >
              Cerrar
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
                ? "Borrar marcadas"
                : busy
                  ? "Aplicando…"
                  : "Aplicar"}
            </Button>
          </div>
        </div>
      </div>
      {helpOpen && (
        <BoardDialog title="¿Cómo funciona?" close={() => setHelpOpen(false)}>
          <div className="grid gap-4 text-sm">
            <section className="grid gap-1.5">
              <h3 className="font-semibold">Botones de selección</h3>
              <ul className="grid gap-1 text-xs text-muted">
                <li>
                  <strong className="text-foreground">Añadir:</strong> marca las
                  tareas que coinciden sin quitar las que ya estaban marcadas.
                </li>
                <li>
                  <strong className="text-foreground">Reemplazar:</strong>{" "}
                  desmarca todo y deja marcadas solo las que coinciden.
                </li>
                <li>
                  <strong className="text-foreground">Desmarcar:</strong> quita
                  la marca únicamente a las tareas que coinciden.
                </li>
                <li>
                  <strong className="text-foreground">
                    Limpiar selección:
                  </strong>{" "}
                  desmarca todas las tareas.
                </li>
              </ul>
            </section>

            <section className="grid gap-1.5">
              <h3 className="font-semibold">Ejemplos de regex</h3>
              <ul className="grid gap-1.5 text-xs text-muted">
                <li>
                  <code className="rounded bg-panel px-1 py-0.5 text-foreground">
                    reunión
                  </code>{" "}
                  — Títulos que contengan la palabra «reunión».
                </li>
                <li>
                  <code className="rounded bg-panel px-1 py-0.5 text-foreground">
                    ^\[TEMP\]
                  </code>{" "}
                  — Títulos que empiecen por «[TEMP]» (<code>^</code> = inicio,{" "}
                  <code>\</code> escapa los corchetes).
                </li>
                <li>
                  <code className="rounded bg-panel px-1 py-0.5 text-foreground">
                    2026$
                  </code>{" "}
                  — Títulos que terminen en «2026» (<code>$</code> = final).
                </li>
                <li>
                  <code className="rounded bg-panel px-1 py-0.5 text-foreground">
                    urgente|importante
                  </code>{" "}
                  — Títulos que contengan «urgente» o «importante» (
                  <code>|</code> = O).
                </li>
                <li>
                  <code className="rounded bg-panel px-1 py-0.5 text-foreground">
                    Factura \d+
                  </code>{" "}
                  — «Factura » seguido de uno o más números (<code>\d+</code>).
                </li>
                <li>
                  <code className="rounded bg-panel px-1 py-0.5 text-foreground">
                    ^Compra
                  </code>{" "}
                  — Títulos que empiecen por «Compra».
                </li>
              </ul>
              <p className="text-xs text-muted">
                Por defecto no distingue mayúsculas y minúsculas; activa la
                casilla si quieres que sí lo haga.
              </p>
            </section>

            <section className="grid gap-1.5">
              <h3 className="font-semibold">Acciones por lotes</h3>
              <ul className="grid gap-1 text-xs text-muted">
                <li>
                  <strong className="text-foreground">Proyecto:</strong> asigna
                  un proyecto o deja las tareas sin proyecto.
                </li>
                <li>
                  <strong className="text-foreground">Fecha:</strong> suma o
                  resta minutos, horas, días, semanas o meses (omite las que no
                  tienen fecha), asigna una fecha fija o quita la fecha.
                </li>
                <li>
                  <strong className="text-foreground">Estado:</strong> cambia
                  las tareas a Pendiente, En curso o Hecha.
                </li>
                <li>
                  <strong className="text-foreground">Etiquetas:</strong> añade
                  o quita etiquetas del tablero sin tocar las demás.
                </li>
                <li>
                  <strong className="text-foreground">Borrar:</strong> abre la
                  confirmación antes de eliminar las tareas marcadas.
                </li>
              </ul>
            </section>

            <div className="flex justify-end border-t border-line pt-3">
              <Button type="button" onClick={() => setHelpOpen(false)}>
                Entendido
              </Button>
            </div>
          </div>
        </BoardDialog>
      )}
    </BoardDialog>
  );
}
