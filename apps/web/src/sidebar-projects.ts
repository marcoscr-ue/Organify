import type { Project } from "@organify/core";

export function orderProjects(projects: Project[], order: readonly string[]) {
  const byId = new Map(projects.map((project) => [project.id, project]));
  const ordered: Project[] = [];
  for (const id of order) {
    const project = byId.get(id);
    if (!project) continue;
    ordered.push(project);
    byId.delete(id);
  }
  return [...ordered, ...byId.values()];
}

export function moveProject(projects: Project[], id: string, targetId: string) {
  const from = projects.findIndex((project) => project.id === id);
  const to = projects.findIndex((project) => project.id === targetId);
  if (from < 0 || to < 0 || from === to) return projects;
  const ordered = [...projects];
  ordered.splice(to, 0, ...ordered.splice(from, 1));
  return ordered;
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
