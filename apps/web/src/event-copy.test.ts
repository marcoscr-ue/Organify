import "./test-spanish";
import { expect, it } from "vitest";
import type { EventOccurrence } from "@organify/core";
import { copyEventOccurrence } from "./event-copy";

const occurrence: EventOccurrence = {
  id: "occurrence",
  originalStart: "2026-12-04T09:00",
  start: "2026-12-05T15:00:00Z",
  end: "2026-12-05T16:30:00Z",
  event: {
    id: "event/1",
    groupId: "event/root",
    title: "Evento desplazado",
    notes: "Notas de esta ocurrencia",
    color: "#123456",
    projectId: "p1",
    reminderMinutes: 10,
    timing: {
      allDay: false,
      start: "2026-12-02T09:00",
      end: "2026-12-02T10:00",
      timeZone: "Europe/Madrid",
    },
    recurrence: { frequency: "daily", interval: 1, until: null },
    exceptions: {
      "2026-12-04T09:00": {
        timing: {
          allDay: false,
          start: "2026-12-05T16:00",
          end: "2026-12-05T17:30",
          timeZone: "Europe/Madrid",
        },
      },
    },
  },
  segment: {
    id: "event/1",
    groupId: null,
    title: "Original",
    notes: "",
    color: null,
    timing: { allDay: true, start: "2026-12-02", end: "2026-12-03" },
    recurrence: null,
  },
};

it("duplica los datos y horario de la ocurrencia elegida sin arrastrar tramos o excepciones", () => {
  const copy = copyEventOccurrence(occurrence, "Europe/Madrid");
  expect(copy).toEqual({
    title: "Evento desplazado (copia)",
    notes: "Notas de esta ocurrencia",
    color: "#123456",
    projectId: "p1",
    reminderMinutes: 10,
    timing: {
      allDay: false,
      start: "2026-12-05T16:00",
      end: "2026-12-05T17:30",
      timeZone: "Europe/Madrid",
    },
    recurrence: null,
  });
  expect(occurrence.event.recurrence).not.toBeNull();
});

it("conserva las fechas de día completo sin desplazarlas por la zona horaria", () => {
  const copy = copyEventOccurrence(
    {
      ...occurrence,
      start: "2026-12-05",
      end: "2026-12-07",
      event: {
        ...occurrence.event,
        timing: { allDay: true, start: "2026-12-02", end: "2026-12-03" },
      },
    },
    "Pacific/Auckland",
  );
  expect(copy.timing).toEqual({
    allDay: true,
    start: "2026-12-05",
    end: "2026-12-07",
  });
});
