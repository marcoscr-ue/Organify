import { expect, it } from "vitest";
import {
  workspaceDestination,
  type WorkspaceRoute,
} from "./workspace-navigation";
const preferences = {
  workspaceView: "routines",
  preserveWorkspaceRoute: true,
} as const;
const route: WorkspaceRoute = {
  section: "tasks",
  inbox: "all",
  layout: "list",
};
it("conserva sección y bandeja al cambiar de espacio y descarta el proyecto", () => {
  for (const section of [
    "home",
    "tasks",
    "routines",
    "events",
    "board",
    "calendar",
  ] as const) {
    const layout =
      section === "board" || section === "calendar" ? section : "list";
    expect(
      workspaceDestination(
        { ...route, section, layout, projectId: "p1" },
        preferences,
        "breadcrumb",
      ),
    ).toEqual({ section, inbox: "all", layout });
  }
  expect(
    workspaceDestination(
      { ...route, inbox: "today" },
      preferences,
      "breadcrumb",
    ),
  ).toEqual({ ...route, inbox: "today" });
});
it("las tarjetas y el breadcrumb sin conservación usan el destino configurado", () => {
  for (const mode of ["default", "breadcrumb"] as const) {
    for (const workspaceView of [
      "board",
      "calendar",
      "events",
      "routines",
      "today",
      "all",
    ] as const) {
      expect(
        workspaceDestination(
          route,
          { workspaceView, preserveWorkspaceRoute: false },
          mode,
        ),
      ).toEqual({
        section:
          workspaceView === "today" || workspaceView === "all"
            ? "tasks"
            : workspaceView,
        inbox: workspaceView === "today" ? "today" : "all",
        layout:
          workspaceView === "board" || workspaceView === "calendar"
            ? workspaceView
            : "list",
      });
    }
  }
  expect(workspaceDestination(route, preferences, "default")).toEqual({
    section: "routines",
    inbox: "all",
    layout: "list",
  });
});
it("el tick permanece en Inicio con cualquier destino predeterminado", () => {
  expect(
    workspaceDestination(
      route,
      { ...preferences, workspaceView: "calendar" },
      "home",
    ),
  ).toEqual({ section: "home", inbox: "all", layout: "list" });
});
