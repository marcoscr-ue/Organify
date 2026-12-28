import "./test-spanish";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import type { CalendarEvent, Item } from "@organify/core";
import { AgendaWidget, TaskWidget } from "./dashboard-lists";

const now = new Date(2026, 11, 22, 12);
const tasks: Item[] = Array.from({ length: 5 }, (_, index) => ({
  id: String(index),
  workspaceId: index === 4 ? "shared" : "personal",
  title: "Tarea " + (index + 1),
  start: now.toISOString(),
  status: "doing",
  order: String(index),
  tagIds: [],
  notes: "",
  props: {},
}));

function renderTasks(inbox: "today" | "in-progress", items: Item[]) {
  return renderToStaticMarkup(
    <TaskWidget
      title="Tareas"
      items={items}
      inbox={inbox}
      now={now}
      onOpen={vi.fn()}
      onOpenTask={vi.fn()}
    />,
  );
}

it("cuenta y muestra la quinta tarea de otro espacio en los dos módulos", () => {
  for (const inbox of ["today", "in-progress"] as const) {
    const html = renderTasks(inbox, tasks);
    expect(html).toContain("5 tareas");
    expect(html).toContain("Tarea 5");
    expect(html.match(/<li>/g)).toHaveLength(5);
  }
});

it("cuenta las completadas de hoy sin listarlas como pendientes", () => {
  const html = renderTasks("today", [
    { ...tasks[0], status: "done" },
    ...tasks.slice(1),
  ]);
  expect(html).toContain("5 tareas · 4 pendientes");
  expect(html).not.toContain("Tarea 1");
});

it("incluye botones para las repeticiones de las dos semanas, con excepciones y cancelaciones", () => {
  const event: CalendarEvent = {
    id: "event/1",
    groupId: null,
    title: "Serie",
    notes: "",
    color: null,
    timing: { allDay: true, start: "2026-12-22", end: "2026-12-23" },
    recurrence: { frequency: "daily", interval: 1, until: null },
    exceptions: {
      "2026-12-23": { cancelled: true },
      "2026-12-27": { title: "Reunión especial" },
    },
  };
  const html = renderToStaticMarkup(
    <AgendaWidget
      events={[event]}
      now={now}
      onOpen={vi.fn()}
      onOpenEvent={vi.fn()}
    />,
  );
  expect(html).toContain('title="Reunión especial"');
  expect(html).not.toContain("2026-12-23");
  expect(html.match(/<li><button/g)).toHaveLength(13);
});
