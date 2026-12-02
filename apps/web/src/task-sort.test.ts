import { expect, it } from "vitest";
import type { Item } from "@organify/core";
import { sortTasks } from "./task-sort";

const items: Item[] = [
  { id: "1", title: "Tarea 10", status: "done", start: "2026-12-03T10:00:00Z" },
  { id: "2", title: "árbol", status: "doing", due: "2026-12-02T10:00:00Z" },
  { id: "3", title: "Tarea 2", status: "todo" },
].map((item) => ({
  workspaceId: "w",
  notes: "",
  props: {},
  tagIds: [],
  order: "a0",
  ...item,
})) as Item[];
const ids = (sorted: Item[]) => sorted.map(({ id }) => id);
it("ordena fechas e incluye vencimientos, dejando las tareas sin fecha al final", () => {
  expect(ids(sortTasks(items, "date", false))).toEqual(["2", "1", "3"]);
  expect(ids(sortTasks(items, "date", true))).toEqual(["1", "2", "3"]);
});
it("ordena nombres en español y estados en las dos direcciones sin mutar la consulta", () => {
  expect(ids(sortTasks(items, "name", false))).toEqual(["2", "3", "1"]);
  expect(ids(sortTasks(items, "name", true))).toEqual(["1", "3", "2"]);
  expect(ids(sortTasks(items, "status", false))).toEqual(["3", "2", "1"]);
  expect(ids(sortTasks(items, "status", true))).toEqual(["1", "2", "3"]);
  expect(ids(items)).toEqual(["1", "2", "3"]);
  expect(sortTasks(items, "manual", true)).toBe(items);
});
