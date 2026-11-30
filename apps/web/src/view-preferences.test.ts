import { afterEach, expect, it, vi } from "vitest";
import { readPreferences } from "./view-preferences";
function saved(values: unknown) {
  vi.stubGlobal("localStorage", { getItem: () => JSON.stringify(values) });
}
afterEach(() => vi.unstubAllGlobals());
it("usa Todas por defecto y conserva las preferencias ajenas a la navegación", () => {
  saved({ startupView: "today", dashboardWidgets: ["agenda"], fontSize: 110 });
  expect(readPreferences()).toMatchObject({
    preserveWorkspaceRoute: true,
    workspaceView: "all",
    dashboardWidgets: ["agenda"],
    fontSize: 110,
  });
  expect(readPreferences()).not.toHaveProperty("startupView");
  expect(readPreferences()).not.toHaveProperty("taskLayout");
});
it("convierte la antigua presentación de tareas en una sección independiente", () => {
  for (const taskLayout of ["board", "calendar"]) {
    saved({ workspaceView: "upcoming", taskLayout });
    expect(readPreferences().workspaceView).toBe(taskLayout);
  }
});
it("respeta los destinos explícitos y no aplica la presentación antigua a otras secciones", () => {
  for (const workspaceView of ["routines", "events", "board", "calendar"]) {
    saved({
      workspaceView,
      taskLayout: "calendar",
      preserveWorkspaceRoute: false,
    });
    expect(readPreferences()).toMatchObject({
      workspaceView,
      preserveWorkspaceRoute: false,
    });
  }
});
it("descarta valores desconocidos y el antiguo Inicio de entrada", () => {
  for (const workspaceView of ["unknown", "home"]) {
    saved({ workspaceView, taskLayout: 42, hideTaskStatus: true });
    expect(readPreferences()).toMatchObject({
      workspaceView: "all",
      hideTaskStatus: true,
    });
  }
});
