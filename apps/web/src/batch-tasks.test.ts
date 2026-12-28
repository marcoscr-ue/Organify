import { describe, expect, it } from "vitest";
import type { Item } from "@organify/core";
import {
  buildBatchDateChanges,
  buildBatchTagChanges,
  compileTaskRegex,
  matchTasksByRegex,
  shiftDateValue,
} from "./batch-tasks";

function makeItem(overrides: Partial<Item> = {}): Item {
  return {
    id: "task-1",
    workspaceId: "ws-1",
    title: "Reunión con Ana",
    status: "todo",
    order: "a0",
    tagIds: [],
    props: {},
    notes: "",
    ...overrides,
  };
}

describe("batch task regex matching", () => {
  it("filtra por regex ignorando mayúsculas por defecto", () => {
    const items = [
      makeItem({ id: "1", title: "[TEMP] Borrar esto" }),
      makeItem({ id: "2", title: "[temp] Otra tarea" }),
      makeItem({ id: "3", title: "Normal" }),
    ];
    expect(matchTasksByRegex(items, "^\\[temp\\]", false)).toEqual({
      ids: ["1", "2"],
    });
    expect(matchTasksByRegex(items, "^\\[temp\\]", true)).toEqual({
      ids: ["2"],
    });
  });

  it("informa de regex inválida", () => {
    expect(compileTaskRegex("[sin-cerrar", false).error).toBeTruthy();
    expect(matchTasksByRegex([makeItem()], "[", false).ids).toEqual([]);
  });
});

describe("batch date shifting", () => {
  it("suma y resta días, semanas, horas, minutos y meses con ajuste fin de mes", () => {
    const jan31 = new Date(2026, 0, 31, 10, 30, 0, 0);
    expect(shiftDateValue(jan31, "add", 1, "months").getMonth()).toBe(1);
    expect(shiftDateValue(jan31, "add", 1, "months").getDate()).toBe(28);
    expect(shiftDateValue(jan31, "add", 2, "days").getDate()).toBe(2);
    expect(shiftDateValue(jan31, "subtract", 1, "weeks").getDate()).toBe(24);
    expect(shiftDateValue(jan31, "add", 90, "minutes").getHours()).toBe(12);
    expect(shiftDateValue(jan31, "add", 90, "minutes").getMinutes()).toBe(0);
    expect(shiftDateValue(jan31, "subtract", 2, "hours").getHours()).toBe(8);
  });

  it("omite tareas sin fecha al desplazar y conserva due/start", () => {
    expect(
      buildBatchDateChanges(makeItem(), {
        mode: "shift",
        direction: "add",
        amount: 1,
        unit: "days",
      }),
    ).toBeUndefined();

    const dueItem = makeItem({
      due: new Date(2026, 5, 10, 9, 0, 0, 0).toISOString(),
      allDay: true,
      recurrence: "FREQ=WEEKLY",
    });
    const shifted = buildBatchDateChanges(dueItem, {
      mode: "shift",
      direction: "add",
      amount: 3,
      unit: "days",
    });
    expect(shifted?.due).toBe(new Date(2026, 5, 13, 9, 0, 0, 0).toISOString());
    expect(shifted?.start).toBeUndefined();
    expect(shifted?.allDay).toBe(true);
    expect(shifted?.recurrence).toBe("FREQ=WEEKLY");

    const timed = buildBatchDateChanges(dueItem, {
      mode: "shift",
      direction: "add",
      amount: 2,
      unit: "hours",
    });
    expect(timed?.allDay).toBe(false);
  });

  it("permite fecha fija y limpiar fecha", () => {
    const item = makeItem({
      start: new Date(2026, 5, 10, 9, 0, 0, 0).toISOString(),
      recurrence: "FREQ=DAILY",
    });
    expect(
      buildBatchDateChanges(item, {
        mode: "fixed",
        date: "2026-07-04",
        time: "14:30",
        allDay: false,
      }),
    ).toEqual({
      start: new Date(2026, 6, 4, 14, 30, 0, 0).toISOString(),
      allDay: false,
      recurrence: "FREQ=DAILY",
    });
    expect(buildBatchDateChanges(item, { mode: "clear" })).toEqual({
      start: undefined,
      due: undefined,
      recurrence: undefined,
      allDay: undefined,
    });
  });
});

describe("batch tag changes", () => {
  it("añade y quita etiquetas sin duplicados", () => {
    const item = makeItem({ tagIds: ["a", "b"] });
    expect(buildBatchTagChanges(item, "add", ["b", "c"])).toEqual([
      "a",
      "b",
      "c",
    ]);
    expect(buildBatchTagChanges(item, "add", ["a"])).toBeUndefined();
    expect(buildBatchTagChanges(item, "remove", ["b", "z"])).toEqual(["a"]);
    expect(buildBatchTagChanges(item, "remove", ["z"])).toBeUndefined();
  });
});
