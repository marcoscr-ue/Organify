import { msg } from "./i18n";
import { useId, useState } from "react";
import type { Project } from "@organify/core";
import { InterfaceIcon } from "./interface-icon";
import { ProjectNavigation } from "./project-navigation";
import {
  compactProjects,
  visibleProjects,
  type ProjectGroup,
} from "./sidebar-projects";
import { viewId } from "./workspace-overview";

export function SidebarProjectList({
  group,
  hidden,
  limit,
  activeId,
  open,
  remove,
  collapsed,
  toggle,
}: {
  group: ProjectGroup;
  hidden: Record<string, string[]>;
  limit: number;
  activeId?: string;
  open: (id: string) => void;
  remove: (project: Project) => void;
  collapsed?: boolean;
  toggle?: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const listId = useId();
  const projects = visibleProjects(group, hidden);
  if (!projects.length) return null;
  const { visible, remaining } = compactProjects(projects, limit, activeId);
  return (
    <nav
      aria-label={toggle ? msg("Projects in {0}", group.name) : msg("Projects")}
      className="grid min-w-0 gap-1"
    >
      {toggle && (
        <button
          type="button"
          className="nav-link flex min-w-0 items-center gap-2 text-left text-xs font-medium text-muted"
          aria-expanded={!collapsed}
          aria-controls={listId}
          onClick={toggle}
        >
          <InterfaceIcon
            name="chevron"
            className={`size-3.5 shrink-0 ${collapsed ? "-rotate-90" : ""}`}
          />
          <span className="min-w-0 flex-1 wrap-anywhere">{group.name}</span>
          <span className="text-xs tabular-nums" aria-hidden="true">
            {projects.length}
          </span>
        </button>
      )}
      <div
        id={listId}
        hidden={collapsed}
        className={`grid min-w-0 gap-1 ${toggle ? "ml-3 border-l border-line pl-1" : ""}`}
      >
        {(expanded ? projects : visible).map((project) =>
          toggle ? (
            <button
              type="button"
              className="nav-link flex min-w-0 items-center gap-2 text-left"
              key={project.id}
              onClick={() => open(viewId(group.space, project.id))}
            >
              <span
                className="project-dot shrink-0"
                style={{ backgroundColor: project.color }}
              />
              <span className="min-w-0 wrap-anywhere">{project.name}</span>
            </button>
          ) : (
            <ProjectNavigation
              key={project.id}
              project={project}
              active={activeId === project.id}
              open={() => open(project.id)}
              save={(changes) =>
                group.space.repositories.projects.update(project.id, changes)
              }
              remove={() => remove(project)}
            />
          ),
        )}
      </div>
      {!collapsed && remaining.length > 0 && (
        <button
          type="button"
          className="nav-link text-sm text-muted"
          aria-expanded={expanded}
          aria-controls={listId}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded
            ? msg("Show less")
            : msg("Show more ({0})", remaining.length)}
        </button>
      )}
    </nav>
  );
}
