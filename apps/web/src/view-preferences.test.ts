import { afterEach, expect, it, vi } from "vitest";
import { readPreferences } from "./view-preferences";
function saved(values: unknown) {
  vi.stubGlobal("localStorage", { getItem: () => JSON.stringify(values) });
}
afterEach(() => vi.unstubAllGlobals());
it("solo interpreta fechas por petición y recuerda etiquetas y avisos", () => {
  saved({ detectDates: "true" });
  expect(readPreferences()).toMatchObject({
    detectDates: false,
    hideTaskTags: false,
    showConfirmations: true,
  });
  const changes = {
    detectDates: true,
    hideTaskTags: true,
    showConfirmations: false,
  };
  saved(changes);
  expect(readPreferences()).toMatchObject(changes);
});
it("conserva el resumen de nube seleccionado y descarta preferencias desconocidas", () => {
  for (const cloudScope of ["account", "project"]) {
    saved({ cloudScope, hideCloudUsage: true });
    expect(readPreferences()).toMatchObject({
      cloudScope,
      hideCloudUsage: true,
    });
  }
  saved({ cloudScope: "other" });
  expect(readPreferences().cloudScope).toBeUndefined();
});
it("mantiene los controles de tarjetas desactivados y todos los proyectos visibles por defecto", () => {
  saved({});
  expect(readPreferences()).toMatchObject({
    hideCloudUsage: false,
    dismissedCloudIntro: false,
    autoScrollDescriptions: false,
    cleanWorkspaceCovers: false,
    sidebarProjectLimit: 0,
    projectOrder: {},
    showProjectTaskCounts: false,
    editAfterCreate: false,
    autoSaveNotes: false,
    backToTop: false,
    taskSort: "manual",
    taskSortDescending: false,
  });
});
it("recupera las preferencias nuevas por dispositivo y sanea límites y proyectos", () => {
  saved({
    autoScrollDescriptions: true,
    cleanWorkspaceCovers: true,
    sidebarProjectLimit: 3,
    showProjectTaskCounts: true,
    editAfterCreate: true,
    sidebarFeaturedProjects: {
      personal: ["p2", "p2", 4, "p1"],
      shared: ["p3"],
      invalid: 8,
    },
  });
  expect(readPreferences()).toMatchObject({
    autoScrollDescriptions: true,
    cleanWorkspaceCovers: true,
    sidebarProjectLimit: 3,
    projectOrder: { personal: ["p2", "p1"], shared: ["p3"] },
    showProjectTaskCounts: true,
    editAfterCreate: true,
  });
  for (const sidebarProjectLimit of [-1, 1.5, 51, "3", null]) {
    saved({ sidebarProjectLimit });
    expect(readPreferences().sidebarProjectLimit).toBe(0);
  }
});
it("sustituye la selección anterior por el nuevo orden y conserva otros espacios", () => {
  saved({
    sidebarFeaturedProjects: { personal: ["p2"], shared: ["s1"] },
    projectOrder: { personal: ["p3", "p1", "p2", "p3", null], invalid: false },
  });
  expect(readPreferences().projectOrder).toEqual({
    personal: ["p3", "p1", "p2"],
    shared: ["s1"],
  });
  expect(readPreferences()).not.toHaveProperty("sidebarFeaturedProjects");
});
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
