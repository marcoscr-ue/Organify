import { expect, it } from "vitest";
import {
  compactProjects,
  projectGroups,
  toggleId,
  visibleProjects,
} from "./sidebar-projects";
import { createTaskRepositories } from "@organify/storage";
import {
  combineWorkspaces,
  overviewStatus,
  viewId,
  type WorkspaceData,
} from "./workspace-overview";

it("no muestra todos los espacios al día si falta una conexión o hay errores de cuota", () => {
  expect(overviewStatus("synced", ["synced"])).toBe("synced");
  expect(overviewStatus("synced", [undefined])).toBe("pending");
  expect(overviewStatus("pending", ["synced", "error"])).toBe("error");
  expect(overviewStatus("synced", ["error", "spaceQuota"])).toBe("spaceQuota");
  expect(overviewStatus("accountQuota", ["synced"])).toBe("accountQuota");
  expect(overviewStatus("synced", [], true)).toBe("error");
});

function data(id: string): WorkspaceData {
  return {
    id,
    name: id,
    repositories: createTaskRepositories(id),
    snapshot: {
      items: [
        {
          id: "task",
          workspaceId: "legacy",
          title: id,
          status: "doing",
          tagIds: ["tag"],
          projectId: "project",
          props: {},
          notes: "",
          order: "a0",
        },
      ],
      projects: [
        { id: "project", workspaceId: "legacy", name: id, order: "a0" },
      ],
      tags: [{ id: "tag", name: id, color: "#224466" }],
      events: [
        {
          id: "event/1",
          projectId: "project",
          groupId: null,
          recurrence: null,
          title: id,
          notes: "",
          color: null,
          timing: { allDay: true, start: "2026-12-01", end: "2026-12-02" },
        },
      ],
      boards: [],
      routines: [],
    },
  };
}
it("separa la visibilidad por espacio y por cuenta y aplica el límite después de ocultar", () => {
  const personal = data("personal");
  const shared = { ...data("equipo"), shared: true };
  shared.snapshot.projects.push(
    { ...shared.snapshot.projects[0], id: "other" },
    { ...shared.snapshot.projects[0], id: "last" },
  );
  const preferences = { projectOrder: {}, sidebarSpaceOrder: {} };
  const [first, second] = projectGroups([personal, shared], "a", preferences);
  const hidden = { [second.id]: toggleId([], "project") };
  const filtered = visibleProjects(second, hidden);
  const { visible, remaining } = compactProjects(filtered, 1, "project");
  expect(visible.map((p) => p.id)).toEqual(["other"]);
  expect(remaining.map((p) => p.id)).toEqual(["last"]);
  expect(visibleProjects(first, hidden)).toEqual(personal.snapshot.projects);
  const [otherAccount] = projectGroups([shared], "b", preferences);
  expect(visibleProjects(otherAccount, hidden)).toEqual(
    shared.snapshot.projects,
  );
  expect(
    visibleProjects(second, {
      [second.id]: toggleId(hidden[second.id], "project"),
    }),
  ).toEqual(shared.snapshot.projects);
});

it("recupera el orden anterior y usa el mismo orden por espacio en Inicio y en la vista conjunta", () => {
  const personal = data("personal");
  const shared = { ...data("equipo"), shared: true };
  shared.snapshot.projects.push({ ...shared.snapshot.projects[0], id: "new" });
  const previous = { projectOrder: { equipo: ["new"] }, sidebarSpaceOrder: {} };
  const [group] = projectGroups([shared], "a", previous);
  expect(group.projects.map((p) => p.id)).toEqual(["new", "project"]);
  const preferences = {
    projectOrder: { ...previous.projectOrder, [group.id]: ["project", "new"] },
    sidebarSpaceOrder: { a: [group.id, "unavailable"] },
  };
  const groups = projectGroups([personal, shared], "a", preferences);
  expect(groups.map((g) => g.name)).toEqual(["equipo", "personal"]);
  expect(groups[0].projects.map((p) => p.id)).toEqual(["project", "new"]);
  expect(projectGroups([shared], "a", preferences)[0]).toEqual(groups[0]);
  expect(
    projectGroups([personal, shared], "b", preferences).map((g) => g.name),
  ).toEqual(["personal", "equipo"]);
});

it("separa identificadores repetidos en vistas conjuntas y conserva los originales al editar", () => {
  const spaces = [data("personal"), data("equipo")];
  const { tasks, projects, events, snapshot } = combineWorkspaces(spaces);
  expect(tasks.size).toBe(2);
  expect(events.size).toBe(2);
  for (const [i, space] of spaces.entries()) {
    const item = snapshot.items[i],
      event = snapshot.events[i];
    expect(item.id).toBe(viewId(space, "task"));
    expect(tasks.get(item.id)?.space.repositories).toBe(space.repositories);
    expect(tasks.get(item.id)?.item).toBe(space.snapshot.items[0]);
    expect(item.tagIds).toEqual([snapshot.tags[i].id]);
    expect(projects.get(item.projectId!)?.project).toBe(
      space.snapshot.projects[0],
    );
    expect(events.get(event.id)?.event).toBe(space.snapshot.events[0]);
    expect(event.projectId).toBe(item.projectId);
  }
  expect(
    combineWorkspaces(spaces.slice(0, 1)).tasks.has(viewId(spaces[1], "task")),
  ).toBe(false);
});
