import { useEffect, useState } from "react";
import type { CalendarEvent, Item, Project } from "@organify/core";
import type { TaskRepositories, TaskSnapshot } from "@organify/storage";
import type { TransferDestination } from "./data-transfer";
import type { SyncStatus } from "./sync-settings";

export function overviewStatus(
  personal: SyncStatus,
  shared: (SyncStatus | undefined)[],
  failed = false,
): SyncStatus {
  const states = new Set([personal, ...shared.map((s) => s ?? "pending")]);
  if (failed) states.add("error");
  return (
    (
      [
        "projectQuota",
        "accountQuota",
        "spaceQuota",
        "error",
        "inactive",
        "pending",
      ] as const
    ).find((status) => states.has(status)) ?? "synced"
  );
}

export const allSpacesId = "all";
export type WorkspaceData = TransferDestination & { snapshot: TaskSnapshot };
export type TaskSource = { item: Item; space: WorkspaceData };

// Use the subscription as the source of truth. Historical Personal items may
// have different workspaceId values after an account is linked.
export function useSharedSnapshots(spaces: TransferDestination[]) {
  const [reads, setReads] = useState(
    new Map<TaskRepositories, TaskSnapshot | null>(),
  );
  useEffect(() => {
    let active = true;
    setReads((previous) => {
      const current = new Map(previous);
      for (const repo of current.keys()) {
        if (!spaces.some((s) => s.repositories === repo)) current.delete(repo);
      }
      return current.size === previous.size ? previous : current;
    });
    const stops = spaces.map(({ repositories }) => {
      function update(value: TaskSnapshot | null) {
        if (active)
          setReads((previous) => new Map(previous).set(repositories, value));
      }
      return repositories.subscribe(update, () => update(null));
    });
    return () => {
      active = false;
      for (const stop of stops) stop();
    };
  }, [spaces]);
  return reads;
}

// Only view keys are qualified. Repositories always receive their local ids.
export function viewId(space: TransferDestination, id: string) {
  return JSON.stringify([space.id, id]);
}

export function combineWorkspaces(spaces: WorkspaceData[]) {
  const tasks = new Map<string, TaskSource>();
  const events = new Map<
    string,
    { event: CalendarEvent; space: WorkspaceData }
  >();
  const projects = new Map<
    string,
    { project: Project; space: WorkspaceData }
  >();
  const snapshot: TaskSnapshot = {
    items: [],
    projects: [],
    events: [],
    routines: [],
    boards: [],
    tags: [],
  };
  for (const space of spaces) {
    const key = (id: string) => viewId(space, id);
    for (const project of space.snapshot.projects) {
      const id = key(project.id);
      projects.set(id, { project, space });
      snapshot.projects.push({ ...project, id });
    }
    for (const tag of space.snapshot.tags)
      snapshot.tags.push({ ...tag, id: key(tag.id) });
    for (const item of space.snapshot.items) {
      const id = key(item.id);
      tasks.set(id, { item, space });
      snapshot.items.push({
        ...item,
        id,
        projectId: item.projectId && key(item.projectId),
        tagIds: item.tagIds.map(key),
      });
    }
    for (const event of space.snapshot.events) {
      const id = key(event.id);
      events.set(id, { event, space });
      snapshot.events.push({
        ...event,
        id,
        projectId: event.projectId && key(event.projectId),
      });
    }
  }
  return { tasks, events, projects, snapshot, spaces };
}
export type Overview = ReturnType<typeof combineWorkspaces>;
