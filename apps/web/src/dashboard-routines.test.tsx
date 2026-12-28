import "./test-spanish";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import type { Routine } from "@organify/core";
import { createTaskRepositories } from "@organify/storage";
import { RoutineWidget } from "./dashboard-routines";
import type { WorkspaceData } from "./workspace-overview";

const start = "2026-12-21";
function routine(
  name: string,
  frequency: "daily" | "weekly" = "daily",
  startsOn = start,
): Routine {
  return {
    id: name,
    name,
    startsOn,
    timeZone: "UTC",
    checks: {},
    pauses: {},
    schedules: {
      [startsOn]: {
        frequency,
        steps: [
          { id: "a", label: "Primero" },
          { id: "b", label: "Segundo" },
        ],
      },
    },
  };
}

function space(name: string, routines: Routine[]): WorkspaceData {
  return {
    id: name,
    name,
    repositories: createTaskRepositories(name),
    snapshot: {
      items: [],
      projects: [],
      boards: [],
      tags: [],
      events: [],
      routines,
    },
  };
}

function render(spaces: WorkspaceData[], day = start, readError = false) {
  return renderToStaticMarkup(
    <RoutineWidget
      spaces={spaces}
      combined={spaces.length > 1}
      now={Date.parse(day + "T12:00Z")}
      loading={false}
      readError={readError}
      onOpen={vi.fn()}
    />,
  );
}

it("muestra pasos y progreso independientes para rutinas con el mismo identificador en dos espacios", () => {
  const personal = space("Personal", [routine("Plan")]);
  const team = space("Equipo", [
    { ...routine("Plan", "weekly"), checks: { [start]: new Set(["a"]) } },
  ]);
  const html = render([personal, team]);
  expect(html).toContain("2 rutinas");
  expect(html).toContain("Diaria · Personal");
  expect(html).toContain("Semanal · Equipo");
  expect(html).toContain("0 de 2");
  expect(html).toContain("1 de 2");
  expect(html.match(/type="checkbox"/g)).toHaveLength(4);
  expect(html.match(/checked=""/g)).toHaveLength(1);
});

it("omite rutinas futuras, pausadas o completas hasta el siguiente ciclo", () => {
  const completed = { [start]: new Set(["a", "b"]) };
  const data = space("Personal", [
    { ...routine("Diaria completa"), checks: completed },
    { ...routine("Semanal completa", "weekly"), checks: completed },
    { ...routine("Pausada"), pauses: { [start]: true } },
    routine("Futura", "daily", "2027-01-01"),
  ]);
  expect(render([data])).toContain("No tienes rutinas pendientes.");
  const tomorrow = render([data], "2026-12-22");
  expect(tomorrow).toContain("Diaria completa");
  expect(tomorrow).not.toContain("Semanal completa");
  expect(tomorrow).not.toContain("Futura");
  expect(tomorrow).not.toContain("Pausada");
  expect(render([data], "2026-12-28")).toContain("Semanal completa");
});

it("distingue un fallo de lectura de la ausencia de rutinas", () => {
  const html = render([], start, true);
  expect(html).toContain('role="alert"');
  expect(html).not.toContain("No tienes rutinas pendientes.");
});
