import { describe, expect, it } from "vitest";
import type { Item } from "@organify/core";
import { taskEvents } from "./task-calendar";

const late = new Date(2026, 10, 28, 23, 55);
const task: Item = {
  id: "task",
  workspaceId: "personal",
  title: "Tarea nocturna",
  status: "todo",
  start: late.toISOString(),
  props: {},
  tagIds: [],
  notes: "",
  order: "a0",
};
const from = new Date(2026, 10, 28);
const until = new Date(2026, 11, 1);
const events = (changes: Partial<Item> = {}) =>
  taskEvents([{ ...task, ...changes }], new Map(), from, until);

describe("tareas del calendario cerca de medianoche", () => {
  it("representa la tarea sin duración en su propio día con un fin explícito", () => {
    const [event] = events();
    expect(event.start).toBe(task.start);
    expect(event.end).toEqual(new Date(+late + 1));
    expect((event.end as Date).getDate()).toBe(late.getDate());
    expect(event.displayEventEnd).toBe(false);
    expect(event.classNames).toContain("calendar-point-task-late");
  });

  it("no usa el tiempo empleado como duración programada", () => {
    expect(events({ props: { spentMinutes: 90 } })[0].end).toEqual(
      new Date(+late + 1),
    );
  });

  it("mantiene las duraciones reales aunque terminen al día siguiente", () => {
    const [event] = events({ props: { estimatedMinutes: 45 } });
    expect(event.end).toEqual(new Date(2026, 10, 29, 0, 40));
    expect(event.classNames).toBeUndefined();
  });

  it("aplica el mismo fin puntual a cada ocurrencia repetible", () => {
    const repeating = events({ recurrence: "FREQ=DAILY" });
    expect(repeating).toHaveLength(3);
    for (const event of repeating) {
      const start = new Date(event.start as string);
      expect(event.end).toEqual(new Date(+start + 1));
      expect((event.end as Date).getDate()).toBe(start.getDate());
    }
  });

  it("trata las tareas que solo tienen vencimiento como marcas puntuales", () => {
    expect(events({ start: undefined, due: task.start })[0].end).toEqual(
      new Date(+late + 1),
    );
  });

  it("conserva las tareas de día completo sin duración horaria artificial", () => {
    const [event] = events({ allDay: true });
    expect(event.start).toBe("2026-11-28");
    expect(event.end).toBeUndefined();
    expect(event.classNames).toBeUndefined();
  });
});
