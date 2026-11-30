import { expect, it } from "vitest";
import {
  workspaceDestination,
  type WorkspaceRoute,
} from "./workspace-navigation";

const preferences = {
  workspaceView: "routines",
  taskLayout: "list",
  preserveWorkspaceRoute: true,
} as const;
const route: WorkspaceRoute = {
  section: "tasks",
  inbox: "all",
  layout: "board",
};

it("conserva Todas y Tablero al cambiar de espacio desde el breadcrumb", () => {
  expect(workspaceDestination(route, preferences, "breadcrumb")).toEqual(route);
});

it("sale del proyecto y conserva Calendario en las tareas generales del destino", () => {
  expect(
    workspaceDestination(
      { ...route, projectId: "project-1", layout: "calendar" },
      preferences,
      "breadcrumb",
    ),
  ).toEqual({ section: "tasks", inbox: "all", layout: "calendar" });
});

it("conserva las secciones y bandejas equivalentes del nuevo espacio", () => {
  for (const section of ["home", "routines", "events"] as const) {
    const current = { ...route, section, projectId: "project-1" };
    expect(workspaceDestination(current, preferences, "breadcrumb")).toEqual({
      section,
      inbox: "all",
      layout: "board",
    });
  }
  expect(
    workspaceDestination(
      { ...route, inbox: "today" },
      preferences,
      "breadcrumb",
    ),
  ).toEqual({ ...route, inbox: "today" });
});

it("aplica los ajustes predeterminados si se desactiva conservar ruta", () => {
  expect(
    workspaceDestination(
      route,
      { ...preferences, preserveWorkspaceRoute: false },
      "breadcrumb",
    ),
  ).toEqual({ section: "routines", inbox: "all", layout: "list" });
});

it("las tarjetas abren siempre la vista predeterminada aunque se conserve la ruta", () => {
  expect(workspaceDestination(route, preferences, "default")).toEqual({
    section: "routines",
    inbox: "all",
    layout: "list",
  });
  expect(
    workspaceDestination(
      route,
      { ...preferences, workspaceView: "upcoming", taskLayout: "calendar" },
      "default",
    ),
  ).toEqual({ section: "tasks", inbox: "upcoming", layout: "calendar" });
});

it("el tick permanece en Inicio independientemente de la vista predeterminada", () => {
  expect(workspaceDestination(route, preferences, "home")).toEqual({
    section: "home",
    inbox: "all",
    layout: "list",
  });
});

it("entrar desde Inicio abre la vista configurada incluso si el espacio ya estaba seleccionado", () => {
  const home: WorkspaceRoute = {
    section: "home",
    inbox: "all",
    layout: "board",
  };
  for (const preserveWorkspaceRoute of [true, false]) {
    expect(
      workspaceDestination(
        home,
        {
          workspaceView: "today",
          taskLayout: "calendar",
          preserveWorkspaceRoute,
        },
        "default",
      ),
    ).toEqual({ section: "tasks", inbox: "today", layout: "calendar" });
    expect(
      workspaceDestination(
        home,
        {
          workspaceView: "events",
          taskLayout: "list",
          preserveWorkspaceRoute,
        },
        "default",
      ),
    ).toEqual({ section: "events", inbox: "all", layout: "list" });
  }
});
