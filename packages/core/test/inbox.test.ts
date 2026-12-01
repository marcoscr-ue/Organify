import { describe, expect, it } from "vitest";
import { matchesInbox, type Item } from "../src/index";

const item: Item = {
  id: "item",
  workspaceId: "workspace",
  title: "Tarea",
  status: "todo",
  order: "a0",
  tagIds: [],
  props: {},
  notes: "",
};
const now = new Date(2026, 10, 15, 12);
const startOfToday = new Date(2026, 10, 15).toISOString();
const startOfTomorrow = new Date(2026, 10, 16).toISOString();

describe("matchesInbox", () => {
  it("separa Hoy y Próximas en la medianoche local", () => {
    expect(matchesInbox({ ...item, start: startOfToday }, "today", now)).toBe(
      true,
    );
    expect(
      matchesInbox({ ...item, start: startOfTomorrow }, "today", now),
    ).toBe(false);
    expect(
      matchesInbox({ ...item, start: startOfTomorrow }, "upcoming", now),
    ).toBe(true);
  });

  it("usa el vencimiento cuando no hay inicio y distingue tareas sin fecha", () => {
    expect(matchesInbox({ ...item, due: startOfToday }, "today", now)).toBe(
      true,
    );
    expect(matchesInbox(item, "undated", now)).toBe(true);
    expect(matchesInbox(item, "all", now)).toBe(true);
  });

  it("muestra una tarea desde el inicio hasta el fin de su duración estimada", () => {
    const start = now.toISOString();
    const scheduled = { ...item, start, props: { estimatedMinutes: 30 } };
    expect(matchesInbox(scheduled, "in-progress", new Date(+now - 1))).toBe(
      false,
    );
    expect(matchesInbox(scheduled, "in-progress", now)).toBe(true);
    expect(
      matchesInbox(scheduled, "in-progress", new Date(+now + 1_799_999)),
    ).toBe(true);
    expect(
      matchesInbox(scheduled, "in-progress", new Date(+now + 1_800_000)),
    ).toBe(false);
  });

  it("excluye tareas completadas, de día completo o sin inicio y estimación", () => {
    const start = now.toISOString();
    const props = { estimatedMinutes: 30 };
    const excluded: Item[] = [
      { ...item, start },
      { ...item, start, props: { spentMinutes: 30 } },
      { ...item, due: start, props },
      { ...item, start, props, allDay: true },
      { ...item, start, props, status: "done" },
    ];
    for (const task of excluded)
      expect(matchesInbox(task, "in-progress", now)).toBe(false);
  });
  it("incluye el estado En curso sin depender de fecha, duración o día completo", () => {
    const doing = { ...item, status: "doing" as const };
    for (const task of [
      doing,
      { ...doing, start: startOfTomorrow },
      { ...doing, start: startOfToday, allDay: true },
      { ...doing, start: startOfToday, props: { estimatedMinutes: 30 } },
    ])
      expect(matchesInbox(task, "in-progress", now)).toBe(true);
  });

  it("excluye tareas eliminadas incluso si estaban marcadas En curso o dentro del horario", () => {
    for (const status of ["doing", "todo", "done"] as const)
      expect(
        matchesInbox(
          {
            ...item,
            status,
            start: now.toISOString(),
            props: { estimatedMinutes: 30 },
            deletedAt: now.toISOString(),
          },
          "in-progress",
          now,
        ),
      ).toBe(false);
  });

  it("sale de En curso al completar o devolver a pendiente una tarea sin horario", () => {
    expect(matchesInbox({ ...item, status: "doing" }, "in-progress", now)).toBe(
      true,
    );
    expect(matchesInbox({ ...item, status: "done" }, "in-progress", now)).toBe(
      false,
    );
    expect(matchesInbox({ ...item, status: "todo" }, "in-progress", now)).toBe(
      false,
    );
  });
});
