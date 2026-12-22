import type { Project } from "@organify/core";
import type { ViewPreferences } from "./view-preferences";
import type { WorkspaceData } from "./workspace-overview";

export type ProjectGroup = {
  id: string;
  name: string;
  space: WorkspaceData;
  projects: Project[];
};

export function projectGroups(
  spaces: WorkspaceData[],
  account: string,
  preferences: Pick<ViewPreferences, "projectOrder" | "sidebarSpaceOrder">,
): ProjectGroup[] {
  const groups = spaces.map((space) => {
    // Older clients keyed shared orders by workspace alone.
    const id = space.shared ? JSON.stringify([account, space.id]) : account;
    const order =
      preferences.projectOrder[id] ??
      (space.shared ? preferences.projectOrder[space.id] : undefined);
    return {
      id,
      name: space.name,
      space,
      projects: orderById(space.snapshot.projects, order ?? []),
    };
  });
  return orderById(groups, preferences.sidebarSpaceOrder[account] ?? []);
}

export function visibleProjects(
  group: ProjectGroup,
  hidden: Record<string, string[]>,
) {
  const excluded = new Set(hidden[group.id]);
  return group.projects.filter(({ id }) => !excluded.has(id));
}

export function orderById<T extends { id: string }>(
  projects: T[],
  order: readonly string[],
) {
  const byId = new Map(projects.map((project) => [project.id, project]));
  const ordered: T[] = [];
  for (const id of order) {
    const project = byId.get(id);
    if (!project) continue;
    ordered.push(project);
    byId.delete(id);
  }
  return [...ordered, ...byId.values()];
}

export function moveById<T extends { id: string }>(
  projects: T[],
  id: string,
  targetId: string,
) {
  const from = projects.findIndex((project) => project.id === id);
  const to = projects.findIndex((project) => project.id === targetId);
  if (from < 0 || to < 0 || from === to) return projects;
  const ordered = [...projects];
  ordered.splice(to, 0, ...ordered.splice(from, 1));
  return ordered;
}

export function toggleId<Id extends string>(ids: Id[], id: Id) {
  return ids.includes(id) ? ids.filter((entry) => entry !== id) : [...ids, id];
}

export function compactProjects(
  projects: Project[],
  limit: number,
  activeId?: string,
) {
  if (!limit || projects.length <= limit)
    return { visible: projects, remaining: [] };
  const first = new Set(projects.slice(0, limit).map(({ id }) => id));
  if (activeId) first.add(activeId);
  return {
    visible: projects.filter(({ id }) => first.has(id)),
    remaining: projects.filter(({ id }) => !first.has(id)),
  };
}
