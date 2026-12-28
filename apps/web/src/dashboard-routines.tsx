import { msg } from "./i18n";
import { useId, useState } from "react";
import type { Routine, RoutineCycle } from "@organify/core";
import { InterfaceIcon } from "./interface-icon";
import { Checklist, checkedCount, routineEntries } from "./routine-checklist";
import type { WorkspaceData } from "./workspace-overview";

function PendingRoutine({
  routine,
  cycle,
  space,
  combined,
}: {
  routine: Routine;
  cycle: RoutineCycle;
  space: WorkspaceData;
  combined: boolean;
}) {
  const titleId = useId();
  const [expanded, setExpanded] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function check(step: string, checked: boolean) {
    setBusy(true);
    setError("");
    try {
      await space.repositories.routines.setStep(
        routine.id,
        cycle.start,
        step,
        checked,
      );
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : msg("Could not save the step."),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="min-w-0 overflow-hidden rounded-lg border border-line">
      <button
        type="button"
        className="flex min-h-11 w-full items-center gap-2 bg-panel px-2.5 py-2 text-left text-xs hover:bg-tint focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
        aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}
      >
        <span id={titleId} className="grid min-w-0 flex-1 gap-0.5">
          <span className="font-semibold wrap-anywhere">{routine.name}</span>
          <span className="text-[0.68rem] text-muted wrap-anywhere">
            {cycle.frequency === "daily"
              ? msg("Daily routine")
              : msg("Weekly routine")}
            {combined && ` · ${space.name}`}
          </span>
        </span>
        <span className="shrink-0 text-[0.68rem] tabular-nums text-accent-ink">
          {checkedCount(cycle)} {msg("of")} {cycle.steps.length}
        </span>
        <InterfaceIcon
          name="chevron"
          className={`size-3.5 shrink-0 text-muted ${expanded ? "" : "-rotate-90"}`}
        />
      </button>
      {expanded && (
        <div role="group" aria-labelledby={titleId} className="p-1">
          <Checklist cycle={cycle} busy={busy} onCheck={check} />
        </div>
      )}
      {error && (
        <p role="alert" className="px-3 py-2 text-xs text-danger">
          {error}
        </p>
      )}
    </li>
  );
}

export function RoutineWidget({
  spaces,
  combined,
  now,
  loading,
  readError,
  onOpen,
}: {
  spaces: WorkspaceData[];
  combined: boolean;
  now: number;
  loading: boolean;
  readError: boolean;
  onOpen: () => void;
}) {
  const pending = spaces.flatMap((space) =>
    routineEntries(space.snapshot.routines, now).pending.map(
      ({ routine, cycle }) => ({ space, routine, cycle }),
    ),
  );

  return (
    <article className="dashboard-widget">
      <div className="dashboard-widget-heading">
        <div className="dashboard-widget-icon">
          <InterfaceIcon name="sparkles" />
        </div>
        <div className="min-w-0">
          <h3>{msg("Pending routines")}</h3>
          <p aria-live="polite">
            {pending.length}{" "}
            {pending.length === 1 ? msg("routine") : msg("routines")}
          </p>
        </div>
      </div>
      {readError ? (
        <p role="alert" className="mt-3 text-xs text-danger">
          {msg("Could not load all routines.")}
        </p>
      ) : (
        loading && (
          <p role="status" className="mt-3 text-xs text-muted">
            {msg("Loading routines…")}
          </p>
        )
      )}
      {pending.length > 0 ? (
        <ul className="dashboard-routine-list">
          {pending.map(({ space, routine, cycle }) => (
            <PendingRoutine
              key={JSON.stringify([space.id, routine.id, cycle.start])}
              space={space}
              routine={routine}
              cycle={cycle}
              combined={combined}
            />
          ))}
        </ul>
      ) : (
        !loading &&
        !readError && (
          <p className="dashboard-widget-empty">
            {msg("No pending routines.")}
          </p>
        )
      )}
      <button type="button" className="dashboard-widget-link" onClick={onOpen}>
        {msg("View routines")}{" "}
        <InterfaceIcon name="chevron" className="size-3.5 -rotate-90" />
      </button>
    </article>
  );
}
