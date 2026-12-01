import type { Inbox } from "@organify/core";
import { inboxes, type ViewPreferences } from "./view-preferences";

export type WorkspaceRoute = {
  section: "home" | "tasks" | "routines" | "events" | "board" | "calendar";
  inbox: Inbox;
  layout: "list" | "board" | "calendar";
  projectId?: string;
};

export type WorkspaceNavigationMode = "default" | "breadcrumb" | "home";

export function workspaceDestination(
  current: WorkspaceRoute,
  preferences: Pick<
    ViewPreferences,
    "workspaceView" | "preserveWorkspaceRoute"
  >,
  mode: WorkspaceNavigationMode,
): Omit<WorkspaceRoute, "projectId"> {
  if (mode === "home") {
    return { section: "home", inbox: "all", layout: "list" };
  }
  if (mode === "breadcrumb" && preferences.preserveWorkspaceRoute) {
    return {
      section: current.section,
      inbox: current.projectId ? "all" : current.inbox,
      layout: current.layout,
    };
  }
  const view = preferences.workspaceView;
  return {
    section:
      view === "routines" ||
      view === "events" ||
      view === "board" ||
      view === "calendar"
        ? view
        : "tasks",
    inbox: inboxes.find(({ id }) => id === view)?.id ?? "all",
    layout: view === "board" || view === "calendar" ? view : "list",
  };
}
