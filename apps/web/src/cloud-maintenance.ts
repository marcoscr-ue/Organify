import { msg } from "./i18n";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import {
  analyzeAccount,
  compactAccount,
  type Analysis,
} from "./cloud-compaction";
import type { WorkspaceSession } from "./workspace-connection";

const week = 7 * 24 * 60 * 60 * 1000;
const retryInterval = 60 * 60 * 1000;
type State = {
  next?: number;
  phase?: "analyzing" | "compacting";
  analysis?: Analysis;
  saved?: number;
  error?: string;
};

// One job per unlocked session, independent of whether Settings is mounted.
export function maintenance(
  session: WorkspaceSession,
  refresh: () => void,
  allowPurge = false,
) {
  const key = "organify.compaction." + session.userId;
  function schedule() {
    try {
      const value = localStorage.getItem(key);
      if (value && Number.isSafeInteger(Number(value))) return Number(value);
    } catch {
      /* Manual maintenance works without persistent preferences. */
    }
  }
  let state: State = { next: schedule() };
  const listeners = new Set<() => void>();
  function update(next: State) {
    state = next;
    for (const notify of listeners) notify();
  }
  let running: AbortController | undefined;
  // Avoid an immediate retry after refreshing usage if saving the schedule fails.
  let retryAfter = 0;
  function setNext(next?: number) {
    try {
      if (next === undefined) localStorage.removeItem(key);
      else localStorage.setItem(key, String(next));
      update({ ...state, next, error: undefined });
    } catch {
      update({
        ...state,
        error: msg("Could not save the schedule on this device."),
      });
    }
  }
  async function run(mode: "analyze" | "manual" | "auto") {
    if (running) return;
    const analysis = state.analysis;
    if (mode === "manual" && !analysis?.savings) return;
    const job = new AbortController();
    running = job;
    const { signal } = job;
    update({
      next: schedule(),
      phase: mode === "manual" ? "compacting" : "analyzing",
    });
    try {
      const plan =
        mode === "manual" && analysis
          ? analysis
          : await analyzeAccount(session, signal, allowPurge);
      signal.throwIfAborted();
      if (mode === "analyze") {
        update({ next: schedule(), analysis: plan });
        return;
      }
      if (mode === "auto" && (schedule() ?? Infinity) > Date.now()) {
        update({ next: schedule() });
        return;
      }
      update({ next: schedule(), phase: "compacting" });
      const saved = await compactAccount(session, plan, signal);
      signal.throwIfAborted();
      retryAfter = Date.now() + week;
      update({ next: schedule(), saved });
      if (state.next !== undefined) setNext(Date.now() + week);
      refresh();
    } catch {
      if (signal.aborted) return;
      if (mode === "auto" && schedule() !== undefined) {
        retryAfter = Date.now() + retryInterval;
        setNext(retryAfter);
      }
      update({
        next: schedule(),
        error:
          state.phase === "analyzing"
            ? msg("Could not verify history. No changes were made.")
            : msg(
                "Could not confirm compaction for all workspaces. Analyze history again.",
              ),
      });
      if (mode !== "analyze") refresh();
    } finally {
      if (running === job) running = undefined;
    }
  }
  return {
    subscribe(notify: () => void) {
      listeners.add(notify);
      return () => {
        listeners.delete(notify);
      };
    },
    snapshot: () => state,
    cancel() {
      running?.abort();
      running = undefined;
    },
    toggle: (enabled: boolean) =>
      setNext(enabled ? Date.now() + week : undefined),
    analyze: () => run("analyze"),
    compact: () => run("manual"),
    check() {
      const next = schedule();
      if (next !== state.next) update({ ...state, next });
      if (
        next !== undefined &&
        Math.max(next, retryAfter) <= Date.now() &&
        !document.hidden
      )
        return run("auto");
    },
  };
}

const empty: State = {};
const idle = () => empty;
const noop = () => () => {};
export function useMaintenance(
  session: WorkspaceSession | undefined,
  checkedAt: number | undefined,
  refresh: () => void,
  allowPurge: boolean,
) {
  const job = useMemo(
    () => session && maintenance(session, refresh, allowPurge),
    [session, refresh, allowPurge],
  );
  const state = useSyncExternalStore(
    job?.subscribe ?? noop,
    job?.snapshot ?? idle,
    idle,
  );
  useEffect(() => () => job?.cancel(), [job]);
  useEffect(() => {
    if (checkedAt) void job?.check();
  }, [checkedAt, job]);
  return { job, state };
}
