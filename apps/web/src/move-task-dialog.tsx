import { msg } from "./i18n";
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
      title={msg("Move to another workspace")}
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
                : msg("Could not move task."),
            );
            setBusy(false);
          }
        }}
      >
        <p className="wrap-anywhere">
          <strong>{item.title}</strong> · {source.name}
        </p>
        <label className="grid gap-1">
          {msg("Destination workspace")}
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
            <option value="">{msg("Choose another workspace")}</option>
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
            {msg("Could not read destination.")}
          </p>
        )}
        {snapshot && snapshot.projects.length > 0 && (
          <fieldset disabled={busy} className="grid min-w-0 gap-1">
            <label>
              {msg("Destination project")}
              <ProjectSelect
                value={project}
                projects={snapshot.projects}
                onChange={setProject}
              />
            </label>
          </fieldset>
        )}
        <p className="text-muted">
          {msg("This will remove it from “")}
          {source.name}
          {msg(
            "” once the cloud confirms the move. Offline moves remain pending on this device. Notes, dates, status and labels are preserved. Custom columns and local reminders don't transfer.",
          )}
        </p>
        {destination?.shared && (
          <p className="rounded-lg bg-tint p-3 text-accent-ink">
            {msg("Members of “")}
            {destination.name}
            {msg("” will see the task and its notes.")}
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
            {msg("Cancel")}
          </button>
          <Button type="submit" disabled={!snapshot || busy}>
            {busy ? msg("Moving…") : msg("Move task")}
          </Button>
        </div>
      </form>
    </BoardDialog>
  );
}
