import { afterEach, expect, it, vi } from "vitest";
import { readPreferences } from "./view-preferences";
function saved(values: unknown) {
  vi.stubGlobal("localStorage", { getItem: () => JSON.stringify(values) });
}
afterEach(() => vi.unstubAllGlobals());
it("activa la decoración navideña por defecto y recuerda si se desactiva", () => {
  saved({});
  expect(readPreferences().christmasDecorations).toBe(true);
  saved({ christmasDecorations: false });
  expect(readPreferences().christmasDecorations).toBe(false);
});
it("recuerda la reducción de movimiento aunque se oculte la decoración", () => {
  saved({ christmasDecorations: true });
  expect(readPreferences().reduceChristmasMotion).toBe(false);
  saved({ christmasDecorations: false, reduceChristmasMotion: true });
  expect(readPreferences().reduceChristmasMotion).toBe(true);
});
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
it("oculta por defecto los espacios del calendario y respeta la opción de mostrarlos", () => {
  for (const hideCalendarWorkspaceNames of [
    undefined,
    null,
    "false",
    true,
    false,
  ]) {
    saved({ hideCalendarWorkspaceNames });
    expect(readPreferences().hideCalendarWorkspaceNames).toBe(
      hideCalendarWorkspaceNames !== false,
    );
  }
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
it("recupera el orden, los pliegues y los elementos ocultos de la barra lateral", () => {
  saved({
    hiddenSidebarProjects: { personal: ["p1", false, "p1", "p2"] },
    sidebarSpaceOrder: { a: ["s2", "s1"], b: null },
    hiddenSidebarSpaces: { a: ["s3"], b: ["s1"] },
    collapsedSidebarSpaces: { a: ["s2", null] },
  });
  expect(readPreferences()).toMatchObject({
    hiddenSidebarProjects: { personal: ["p1", "p2"] },
    sidebarSpaceOrder: { a: ["s2", "s1"] },
    hiddenSidebarSpaces: { a: ["s3"], b: ["s1"] },
    collapsedSidebarSpaces: { a: ["s2"] },
  });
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
it("activa las rutinas del panel solo al elegirlas en Personalizar", () => {
  saved({});
  expect(readPreferences().dashboardWidgets).not.toContain("routines");
  saved({ dashboardWidgets: ["routines", "agenda", "routines", "other"] });
  expect(readPreferences().dashboardWidgets).toEqual(["routines", "agenda"]);
});
it("respeta el orden previo del panel y añade los módulos ocultos sin activarlos", () => {
  saved({ dashboardWidgets: ["agenda", "today", "today", "other"] });
  expect(readPreferences()).toMatchObject({
    dashboardWidgets: ["agenda", "today"],
    dashboardWidgetOrder: [
      "agenda",
      "today",
      "in-progress",
      "routines",
      "calendar",
    ],
  });
});
it("recupera las posiciones de los módulos ocultos y completa órdenes parciales", () => {
  const dashboardWidgetOrder = [
    "calendar",
    "routines",
    "other",
    "calendar",
    null,
    "today",
  ];
  saved({ dashboardWidgetOrder, dashboardWidgets: [] });
  const empty = readPreferences();
  expect(empty.dashboardWidgets).toEqual([]);
  expect(empty.dashboardWidgetOrder).toEqual([
    "calendar",
    "routines",
    "today",
    "in-progress",
    "agenda",
  ]);
  saved({ ...empty, dashboardWidgets: ["today", "agenda", "routines"] });
  expect(readPreferences().dashboardWidgets).toEqual([
    "routines",
    "today",
    "agenda",
  ]);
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
