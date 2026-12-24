import {
  routineProgress,
  type Routine,
  type RoutineCycle,
} from "@organify/core";

export function routineEntries(routines: Routine[], now: number) {
  const entries = routines.map((routine) => ({
    routine,
    ...routineProgress(routine, now),
  }));
  const active = entries.filter(
    ({ cycle, started }) => started && !cycle.paused,
  );
  const pending = active.filter(({ cycle }) => !cycle.complete);
  return { entries, active, pending };
}

export function checkedCount(cycle: RoutineCycle) {
  return cycle.steps.filter(({ id }) => cycle.checked.has(id)).length;
}

export function Checklist({
  cycle,
  busy,
  onCheck,
}: {
  cycle: RoutineCycle;
  busy: boolean;
  onCheck: (id: string, checked: boolean) => void;
}) {
  return (
    <div className="routine-checklist">
      {cycle.steps.map(({ id, label }) => (
        <label className="routine-step" key={id}>
          <input
            type="checkbox"
            checked={cycle.checked.has(id)}
            disabled={busy}
            onChange={(event) => onCheck(id, event.currentTarget.checked)}
          />
          <span>{label}</span>
        </label>
      ))}
    </div>
  );
}
