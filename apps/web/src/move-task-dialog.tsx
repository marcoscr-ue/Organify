import { useState, useMemo } from "react";
import type { Item } from "@organify/core";
import { BoardDialog } from "./task-tags";
import { Button } from "./components/ui/button";
import type { TransferDestination } from "./data-transfer";
import { ProjectSelect } from "./task-controls";
import { useSharedSnapshots } from "./workspace-overview";

export function MoveTaskDialog({
  item,
  source,
  destinations,
  close,
  move,
}: {
  item: Item;
  source: TransferDestination;
  destinations: TransferDestination[];
  close: () => void;
  move: (destination: TransferDestination, projectId?: string) => Promise<void>;
}) {
  const [id, select] = useState("");
  const [project, setProject] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const destination = destinations.find(
    (d) => d.id === id && d.id !== source.id,
  );
  const spaces = useMemo(
    () => (destination ? [destination] : []),
    [destination],
  );
  const data = useSharedSnapshots(spaces);
  const snapshot = destination && data.get(destination.repositories);
  return (
    <BoardDialog
      title="Mover a otro espacio"
      close={() => {
        if (!busy) close();
      }}
    >
      <form
        className="grid gap-4 text-sm"
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy || !destination || !snapshot) return;
          setBusy(true);
          try {
            await move(destination, project || undefined);
            close();
          } catch (cause) {
            setError(
              cause instanceof Error
                ? cause.message
                : "No se pudo mover la tarea.",
            );
            setBusy(false);
          }
        }}
      >
        <p className="wrap-anywhere">
          <strong>{item.title}</strong> · {source.name}
        </p>
        <label className="grid gap-1">
          Espacio de destino
          <select
            className="field min-w-0"
            required
            disabled={busy}
            value={destination?.id ?? ""}
            onChange={(e) => {
              select(e.target.value);
              setProject("");
              setError("");
            }}
          >
            <option value="">Elige otro espacio</option>
            {destinations
              .filter((d) => d.id !== source.id)
              .map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
          </select>
        </label>
        {snapshot === null && (
          <p role="alert" className="text-danger">
            No se pudo leer el destino.
          </p>
        )}
        {snapshot && snapshot.projects.length > 0 && (
          <fieldset disabled={busy} className="grid min-w-0 gap-1">
            <label>
              Proyecto de destino
              <ProjectSelect
                value={project}
                projects={snapshot.projects}
                onChange={setProject}
              />
            </label>
          </fieldset>
        )}
        <p className="text-muted">
          Se eliminará de «{source.name}» cuando la nube confirme el traslado.
          Sin conexión quedará pendiente en este dispositivo. Se conservan las
          notas, fechas, estado y etiquetas. La columna personalizada y los
          recordatorios locales no se trasladan.
        </p>
        {destination?.shared && (
          <p className="rounded-lg bg-tint p-3 text-accent-ink">
            Los miembros de «{destination.name}» podrán ver la tarea y sus
            notas.
          </p>
        )}
        {error && (
          <p role="alert" className="text-danger">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button
            type="button"
            className="nav-link"
            disabled={busy}
            onClick={close}
          >
            Cancelar
          </button>
          <Button type="submit" disabled={!snapshot || busy}>
            {busy ? "Moviendo…" : "Mover tarea"}
          </Button>
        </div>
      </form>
    </BoardDialog>
  );
}
