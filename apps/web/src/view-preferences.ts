import { useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";
import type { Inbox } from "@organify/core";
import type { TaskSort } from "./task-sort";

export const inboxes = [
  { id: "today", label: "Hoy" },
  { id: "in-progress", label: "En curso" },
  { id: "all", label: "Todas" },
  { id: "upcoming", label: "Próximas" },
  { id: "undated", label: "Sin fecha" },
] as const satisfies ReadonlyArray<{ id: Inbox; label: string }>;

export const dashboardWidgetIds = [
  "today",
  "in-progress",
  "agenda",
  "calendar",
] as const;
export type DashboardWidgetId = (typeof dashboardWidgetIds)[number];

const defaultDashboardWidgets: DashboardWidgetId[] = [
  "today",
  "in-progress",
  "agenda",
];

export const workspaceViews = [
  ...inboxes.map(({ id, label }) => ({ id, label: `Tareas / ${label}` })),
  { id: "routines", label: "Rutinas" },
  { id: "events", label: "Eventos" },
  { id: "board", label: "Tablero" },
  { id: "calendar", label: "Calendario" },
] as const;

export const taskLayouts = [
  { id: "list", label: "Lista", icon: "list" },
  { id: "board", label: "Tablero", icon: "board" },
  { id: "calendar", label: "Calendario", icon: "calendar" },
] as const;

export const fontSizes = [100, 110, 125] as const;
export type CloudScope = "project" | "account";

const storageKey = "organify.view-preferences";

export function readPreferences() {
  let saved: Record<string, unknown> | null = null;
  try {
    saved = JSON.parse(localStorage.getItem(storageKey) ?? "null");
  } catch {
    // Use defaults if the stored preferences cannot be read.
  }
  const savedWidgets = Array.isArray(saved?.dashboardWidgets)
    ? saved.dashboardWidgets.filter(
        (widget): widget is DashboardWidgetId =>
          typeof widget === "string" &&
          dashboardWidgetIds.includes(widget as DashboardWidgetId),
      )
    : [...defaultDashboardWidgets];

  const savedView =
    workspaceViews.find(({ id }) => id === saved?.workspaceView)?.id ?? "all";
  // Translate the former task presentation into an independent destination.
  const workspaceView =
    inboxes.some(({ id }) => id === savedView) &&
    (saved?.taskLayout === "board" || saved?.taskLayout === "calendar")
      ? saved.taskLayout
      : savedView;

  const cloudScope: CloudScope | undefined =
    saved?.cloudScope === "project" || saved?.cloudScope === "account"
      ? saved.cloudScope
      : undefined;
  return {
    backToTop: saved?.backToTop === true,
    hideCloudUsage: saved?.hideCloudUsage === true,
    cloudScope,
    dismissedCloudIntro: saved?.dismissedCloudIntro === true,
    detectDates: saved?.detectDates === true,
    hideTaskTags: saved?.hideTaskTags === true,
    showConfirmations: saved?.showConfirmations !== false,
    editAfterCreate: saved?.editAfterCreate === true,
    autoSaveNotes: saved?.autoSaveNotes === true,
    taskSort: (saved?.taskSort === "name" ||
    saved?.taskSort === "status" ||
    saved?.taskSort === "date"
      ? saved.taskSort
      : "manual") as TaskSort,
    taskSortDescending: saved?.taskSortDescending === true,
    showProjectTaskCounts: saved?.showProjectTaskCounts === true,
    autoScrollDescriptions: saved?.autoScrollDescriptions === true,
    cleanWorkspaceCovers: saved?.cleanWorkspaceCovers === true,
    sidebarProjectLimit:
      typeof saved?.sidebarProjectLimit === "number" &&
      Number.isInteger(saved.sidebarProjectLimit) &&
      saved.sidebarProjectLimit >= 0 &&
      saved.sidebarProjectLimit <= 50
        ? saved.sidebarProjectLimit
        : 0,
    projectOrder: Object.fromEntries(
      Object.entries({
        ...(saved?.sidebarFeaturedProjects &&
        typeof saved.sidebarFeaturedProjects === "object" &&
        !Array.isArray(saved.sidebarFeaturedProjects)
          ? saved.sidebarFeaturedProjects
          : {}),
        ...(saved?.projectOrder &&
        typeof saved.projectOrder === "object" &&
        !Array.isArray(saved.projectOrder)
          ? saved.projectOrder
          : {}),
      })
        .filter(([, ids]) => Array.isArray(ids))
        .map(([space, ids]) => [
          space,
          [
            ...new Set(
              (ids as unknown[]).filter(
                (id): id is string => typeof id === "string",
              ),
            ),
          ],
        ]),
    ) as Record<string, string[]>,
    preserveWorkspaceRoute: saved?.preserveWorkspaceRoute !== false,
    workspaceView,
    dashboardWidgets: [...new Set(savedWidgets)],
    dashboardWorkspaceRows:
      [0, 1, 2, 3, 4, 5].find(
        (rows) => rows === saved?.dashboardWorkspaceRows,
      ) ?? 0,
    dashboardProjectRows:
      [0, 1, 2, 3, 4, 5].find((rows) => rows === saved?.dashboardProjectRows) ??
      0,
    hideTaskStatus: saved?.hideTaskStatus === true,
    fontSize: fontSizes.find((size) => size === saved?.fontSize) ?? 100,
    tasksInWindows: saved?.tasksInWindows === true,
  };
}

export const supportsFontSize = !Capacitor.isNativePlatform();

export function applyViewPreferences(
  { fontSize, hideTaskStatus } = readPreferences(),
) {
  const root = document.documentElement;
  root.style.fontSize =
    supportsFontSize && fontSize !== 100 ? `${fontSize}%` : "";
  root.toggleAttribute("data-hide-task-status", hideTaskStatus);
}

export function useViewPreferences() {
  const [values, setValues] = useState(readPreferences);

  useEffect(() => {
    function syncPreferences(event: StorageEvent) {
      if (event.key !== storageKey && event.key !== null) return;
      const next = readPreferences();
      applyViewPreferences(next);
      setValues(next);
    }
    window.addEventListener("storage", syncPreferences);
    return () => window.removeEventListener("storage", syncPreferences);
  }, []);

  function save(changes: Partial<typeof values>) {
    const next = { ...readPreferences(), ...changes };
    localStorage.setItem(storageKey, JSON.stringify(next));
    applyViewPreferences(next);
    setValues(next);
  }

  return { ...values, save };
}

export type ViewPreferences = ReturnType<typeof useViewPreferences>;
