import { expect, it } from "vitest";
import type { Project } from "@organify/core";
import { compactProjects, moveById, orderById } from "./sidebar-projects";

const projects: Project[] = ["a", "b", "c", "d"].map((id) => ({
  id,
  name: id,
  order: id,
  workspaceId: "personal",
}));

it("mantiene el orden habitual sin límite y cuando todos caben", () => {
  expect(compactProjects(projects, 0)).toEqual({
    visible: projects,
    remaining: [],
  });
  expect(compactProjects(projects, 4)).toEqual({
    visible: projects,
    remaining: [],
  });
});
it("prioriza los elegidos, completa huecos e ignora IDs de otros espacios", () => {
  const { visible, remaining } = compactProjects(
    orderById(projects, ["c", "other-space", "c"]),
    2,
  );
  expect(visible.map(({ id }) => id)).toEqual(["c", "a"]);
  expect(remaining.map(({ id }) => id)).toEqual(["b", "d"]);
});
it("mantiene visible el proyecto abierto sin duplicarlo al expandir", () => {
  const { visible, remaining } = compactProjects(
    orderById(projects, ["c"]),
    1,
    "d",
  );
  expect(visible.map(({ id }) => id)).toEqual(["c", "d"]);
  expect(new Set([...visible, ...remaining].map(({ id }) => id)).size).toBe(
    projects.length,
  );
});
it("aplica un orden completo y añade los proyectos creados mientras el diálogo estaba abierto", () => {
  expect(
    orderById(projects, ["d", "missing", "b", "d"]).map(({ id }) => id),
  ).toEqual(["d", "b", "a", "c"]);
  expect(orderById(projects, []).map(({ id }) => id)).toEqual([
    "a",
    "b",
    "c",
    "d",
  ]);
});
it("permite mover en ambos sentidos sin duplicar ni perder proyectos", () => {
  const moved = moveById(projects, "a", "d");
  expect(moved.map(({ id }) => id)).toEqual(["b", "c", "d", "a"]);
  expect(moveById(moved, "a", "b").map(({ id }) => id)).toEqual([
    "a",
    "b",
    "c",
    "d",
  ]);
  expect(moveById(projects, "unknown", "a")).toBe(projects);
  expect(moveById(projects, "b", "b")).toBe(projects);
});
