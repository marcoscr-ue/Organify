import { msg } from "./i18n";
import type { ReactNode } from "react";
import { statuses, type Item, type Project, type Status } from "@organify/core";
import { InterfaceIcon } from "./interface-icon";
import { isOverdue } from "./task-deadline";

export function TaskField({
  label,
  resetLabel,
  onReset,
  disabled,
  className = "",
  children,
}: {
  label: string;
  resetLabel: string;
  onReset: () => void;
  disabled: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={`flex min-w-0 items-end gap-1 ${className}`}>
      <label className="grid min-w-0 flex-1 gap-1 text-sm">
        {label}
        {children}
      </label>
      <button
        type="button"
        className="nav-link grid size-9 shrink-0 place-items-center p-0 disabled:opacity-40"
        aria-label={resetLabel}
        title={resetLabel}
        disabled={disabled}
        onClick={onReset}
      >
        <InterfaceIcon name="reset" />
      </button>
    </div>
  );
}

export const statusLabels: Record<Status, string> = {
  todo: msg("Pending"),
  doing: msg("In progress"),
  done: msg("Done"),
};

export function TaskStatusIcon({ item, now }: { item: Item; now: number }) {
  const done = item.status === "done";
  if (!done && !isOverdue(item, now)) return null;

  const label = done ? msg("Task completed") : msg("Overdue task");
  return (
    <svg
      role="img"
      aria-label={label}
      className={`task-status-icon size-5 shrink-0 ${done ? "text-success" : "text-danger"}`}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <title>{label}</title>
      {done ? (
        <path d="m5 12 4 4L19 6" />
      ) : (
        <>
          <circle cx="12" cy="13" r="7" />
          <path d="M12 9v4l2 2M5 3 2 6m17-3 3 3M7 19l-2 2m12-2 2 2" />
        </>
      )}
    </svg>
  );
}

export function StatusSelect({
  value,
  onChange,
}: {
  value: Status;
  onChange: (status: Status) => void;
}) {
  return (
    <select
      className="field"
      aria-label={msg("Status")}
      value={value}
      onChange={(event) => {
        const status = statuses.find((value) => value === event.target.value);
        if (status) onChange(status);
      }}
    >
      {statuses.map((status) => (
        <option key={status} value={status}>
          {statusLabels[status]}
        </option>
      ))}
    </select>
  );
}

export function ProjectSelect({
  value,
  onChange,
  projects,
}: {
  value: string;
  onChange: (id: string) => void;
  projects: Project[];
}) {
  return (
    <select
      className="field"
      aria-label={msg("Project")}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    >
      <option value="">{msg("No project")}</option>
      {projects.map((project) => (
        <option key={project.id} value={project.id}>
          {project.name}
        </option>
      ))}
    </select>
  );
}
