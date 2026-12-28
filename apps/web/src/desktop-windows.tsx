import { msg } from "./i18n";
import { useEffect, useState } from "react";
import { statuses, type Id, type Inbox, type Status } from "@organify/core";
import type { CalendarPosition } from "./calendar-view";
import { InterfaceIcon } from "./interface-icon";

declare global {
  interface Window {
    __TAURI__?: {
      event?: {
        listen: (
          event: string,
          handler: () => void,
          options: { target: string },
        ) => Promise<() => void>;
      };
      window?: {
        getCurrentWindow: () => {
          label: string;
          isMaximized: () => Promise<boolean>;
          toggleMaximize: () => Promise<void>;
          close: () => Promise<void>;
        };
      };
      core: {
        invoke: (
          command: string,
          args?: Record<string, unknown>,
        ) => Promise<unknown>;
      };
    };
  }
}

export const desktopWindow = window.__TAURI__?.window?.getCurrentWindow();

type FloatingView = (
  | { kind: "task"; id: Id; edit: boolean; created?: boolean }
  | {
      kind: "board" | "calendar";
      inbox: Inbox;
      projectId?: Id;
      status?: Status;
      tags?: Id[];
      search: string;
      position?: CalendarPosition;
    }
) & { database?: string };

export function readFloatingView(): FloatingView | undefined {
  if (!desktopWindow || desktopWindow.label === "main") return;
  const params = new URLSearchParams(location.hash.slice(1));
  const database = params.get("database") ?? undefined;
  const kind = params.get("floating");
  if (kind === "task") {
    const id = params.get("task");
    if (id)
      return {
        kind,
        id,
        edit: params.get("edit") === "true",
        created: params.get("created") === "true",
        database,
      };
  }
  if (kind === "board" || kind === "calendar") {
    const inbox = params.get("inbox");
    const view = params.get("view");
    const date = params.get("date");
    return {
      kind,
      database,
      inbox:
        inbox === "today" ||
        inbox === "in-progress" ||
        inbox === "upcoming" ||
        inbox === "undated"
          ? inbox
          : "all",
      projectId: params.get("project") || undefined,
      status: statuses.find((status) => status === params.get("status")),
      tags: params.get("tags")?.split(",").filter(Boolean),
      search: params.get("search") ?? "",
      position: view && date ? { view, date } : undefined,
    };
  }
}

export async function openFloatingView(view: FloatingView, title?: string) {
  const params =
    view.kind === "task"
      ? {
          task: view.id,
          edit: String(view.edit),
          created: String(!!view.created),
        }
      : {
          inbox: view.inbox,
          project: view.projectId ?? "",
          status: view.status ?? "",
          tags: view.tags?.join(",") ?? "",
          search: view.search,
          view: view.position?.view ?? "",
          date: view.position?.date ?? "",
        };
  const context = new URLSearchParams();
  if (view.database) context.set("database", view.database);
  for (const [key, value] of Object.entries(params)) context.set(key, value);
  return window.__TAURI__?.core.invoke("open_floating_window", {
    kind: view.kind,
    taskId: view.kind === "task" ? view.id : null,
    edit: view.kind === "task" && view.edit,
    title: title ?? null,
    context: context.toString(),
  });
}

export function FloatButton({
  label,
  onClick,
  disabled,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      className="nav-link flex items-center gap-1.5 text-xs"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
    >
      <InterfaceIcon name="popout" />
      {msg("Open in window")}
    </button>
  );
}

export function DesktopWindowControls() {
  const [maximized, setMaximized] = useState(false);
  useEffect(() => {
    const current = desktopWindow;
    if (!current) return;
    let active = true;
    function refresh() {
      void current
        ?.isMaximized()
        .then((value) => {
          if (active) setMaximized(value);
        })
        .catch(console.error);
    }
    refresh();
    window.addEventListener("resize", refresh);
    return () => {
      active = false;
      window.removeEventListener("resize", refresh);
    };
  }, []);
  const current = desktopWindow;
  const tauri = window.__TAURI__;
  if (!current || !tauri) return null;
  const buttons = [
    {
      label: msg("Minimize to system tray"),
      path: "M0 5h10",
      run: () => tauri.core.invoke("minimize_to_tray"),
    },
    {
      label: maximized ? msg("Restore") : msg("Maximize"),
      path: maximized ? "M2 2V0h8v8H8M0 2h8v8H0z" : "M0 0h10v10H0z",
      run: async () => {
        await current.toggleMaximize();
        setMaximized(await current.isMaximized());
      },
    },
    {
      label: msg("Close"),
      danger: true,
      path: "m0 0 10 10m0-10L0 10",
      run: () => current.close(),
    },
  ];
  return (
    <div
      role="group"
      aria-label={msg("Window controls")}
      className="flex shrink-0 self-start"
    >
      {buttons.map(({ label, path, run, danger }) => (
        <button
          key={label}
          type="button"
          aria-label={label}
          title={label}
          onClick={() => void run().catch(console.error)}
          className={`grid h-8 w-11 place-items-center focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary ${danger ? "hover:bg-[#c42b1c] hover:text-white" : "hover:bg-foreground/8"}`}
        >
          <svg
            aria-hidden="true"
            className="size-3"
            viewBox="-1 -1 12 12"
            fill="none"
            stroke="currentColor"
          >
            <path d={path} />
          </svg>
        </button>
      ))}
    </div>
  );
}

export function DesktopPreference({
  command,
  children,
}: {
  command: "minimize_on_close" | "maximize_on_startup";
  children: string;
}) {
  const [enabled, setEnabled] = useState<boolean>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    void window.__TAURI__?.core
      .invoke(command)
      .then((value) => setEnabled(value === true))
      .catch(() => setError(msg("Could not read setting.")));
  }, [command]);

  async function update(next: boolean) {
    setBusy(true);
    setError("");
    try {
      const value = await window.__TAURI__?.core.invoke(command, {
        enabled: next,
      });
      setEnabled(value === true);
    } catch {
      setError(msg("Could not save setting."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-1 text-sm">
      <label className="flex items-start gap-2">
        <input
          type="checkbox"
          className="mt-0.5 accent-primary"
          checked={enabled === true}
          disabled={enabled === undefined || busy}
          onChange={(event) => void update(event.target.checked)}
        />
        {children}
      </label>
      {error && (
        <p role="alert" className="text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

export function ExperimentalUpdates() {
  const [enabled, setEnabled] = useState<boolean>();
  const [checking, setChecking] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    void window.__TAURI__?.core
      .invoke("experimental_updates")
      .then((value) => {
        if (typeof value === "boolean") setEnabled(value);
        else setMessage(msg("Available on installations with an updater."));
      })
      .catch(() => setMessage(msg("Could not read setting.")));
  }, []);

  async function change(next: boolean) {
    const tauri = window.__TAURI__;
    if (!tauri) return;
    setChecking(true);
    setMessage("");
    try {
      await tauri.core.invoke("experimental_updates", { enabled: next });
      setEnabled(next);
      if (next) {
        setMessage(msg("Checking for experimental updates…"));
        const installed = await tauri.core.invoke("check_experimental_update");
        setMessage(
          installed
            ? msg("Update installed.")
            : msg("No newer experimental version available."),
        );
      }
    } catch {
      setMessage(msg("Could not complete the operation. Please try again."));
    } finally {
      setChecking(false);
    }
  }

  return (
    <div className="grid gap-2 text-sm">
      <label className="flex items-start gap-2">
        <input
          type="checkbox"
          className="mt-0.5 accent-primary"
          checked={enabled === true}
          disabled={enabled === undefined || checking}
          onChange={(event) => void change(event.target.checked)}
        />
        {msg("Try experimental updates")}
      </label>
      <p className="text-muted">
        {msg("Install the latest preview when available. The app may restart.")}
      </p>
      {message && <p role="status">{message}</p>}
    </div>
  );
}
