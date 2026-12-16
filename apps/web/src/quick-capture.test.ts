import { expect, it } from "vitest";
import { parseCapture } from "./quick-capture";

const now = new Date(2026, 10, 15, 11);

it("mantiene el título literal por defecto, incluso cuando contiene fechas", () => {
  expect(parseCapture("  Tarea noche ")).toEqual({ title: "Tarea noche" });
  expect(parseCapture("Reunión mañana a las 10:00")).toEqual({
    title: "Reunión mañana a las 10:00",
  });
});

it("extrae una fecha y hora en español conservando el título", () => {
  expect(parseCapture("reunión con Ana mañana a las 10:00", true, now)).toEqual(
    {
      title: "reunión con Ana",
      start: new Date(2026, 10, 16, 10).toISOString(),
      allDay: false,
    },
  );
});

it("mantiene las capturas sin fecha y distingue el día completo", () => {
  expect(parseCapture("Comprar pan", true, now)).toEqual({
    title: "Comprar pan",
  });
  expect(parseCapture("Comprar pan mañana", true, now)).toEqual({
    title: "Comprar pan",
    start: new Date(2026, 10, 16).toISOString(),
    allDay: true,
  });
});
