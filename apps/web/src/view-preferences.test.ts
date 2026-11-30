import { afterEach, expect, it, vi } from "vitest";
import { readPreferences } from "./view-preferences";

function saved(values: unknown) {
  vi.stubGlobal("localStorage", {
    getItem: () => JSON.stringify(values),
  });
}

afterEach(() => vi.unstubAllGlobals());

it("conserva las preferencias anteriores y usa Todas/Lista para los ajustes nuevos", () => {
  saved({ startupView: "today", dashboardWidgets: ["agenda"], fontSize: 110 });
  expect(readPreferences()).toMatchObject({
    preserveWorkspaceRoute: true,
    workspaceView: "all",
    taskLayout: "list",
    dashboardWidgets: ["agenda"],
    fontSize: 110,
  });
});

it("ignora la antigua vista de arranque y conserva los ajustes de espacios y tareas", () => {
  saved({
    startupView: "board",
    workspaceView: "routines",
    taskLayout: "board",
  });
  expect(readPreferences()).toMatchObject({
    workspaceView: "routines",
    taskLayout: "board",
  });
  expect(readPreferences()).not.toHaveProperty("startupView");
  saved({ workspaceView: "upcoming", taskLayout: "calendar" });
  expect(readPreferences()).toMatchObject({
    workspaceView: "upcoming",
    taskLayout: "calendar",
  });
});

it("permite desactivar la conservación de ruta sin perder las vistas predeterminadas", () => {
  saved({
    preserveWorkspaceRoute: false,
    workspaceView: "events",
    taskLayout: "calendar",
  });
  expect(readPreferences()).toMatchObject({
    preserveWorkspaceRoute: false,
    workspaceView: "events",
    taskLayout: "calendar",
  });
});

it("descarta valores desconocidos sin perder las demás preferencias", () => {
  saved({ workspaceView: "unknown", taskLayout: 42, hideTaskStatus: true });
  expect(readPreferences()).toMatchObject({
    workspaceView: "all",
    taskLayout: "list",
    hideTaskStatus: true,
  });
});

it("sustituye el antiguo Inicio de entrada al espacio por Tareas / Todas", () => {
  saved({
    workspaceView: "home",
    taskLayout: "calendar",
    preserveWorkspaceRoute: true,
  });
  expect(readPreferences()).toMatchObject({
    workspaceView: "all",
    taskLayout: "calendar",
    preserveWorkspaceRoute: true,
  });
});
