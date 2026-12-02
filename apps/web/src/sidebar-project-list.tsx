import { useId, useState } from "react";
import type { Project, ProjectChanges } from "@organify/core";
import { ProjectNavigation } from "./project-navigation";
import { compactProjects } from "./sidebar-projects";

export function SidebarProjectList({
  projects,
  limit,
  activeId,
  open,
  save,
  remove,
}: {
  projects: Project[];
  limit: number;
  activeId?: string;
  open: (id: string) => void;
  save: (id: string, changes: ProjectChanges) => Promise<void>;
  remove: (project: Project) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const listId = useId();
  const { visible, remaining } = compactProjects(projects, limit, activeId);
  return (
    <nav aria-label="Proyectos" className="grid min-w-0 gap-1">
      <div id={listId} className="grid min-w-0 gap-1">
        {(expanded ? projects : visible).map((project) => (
          <ProjectNavigation
            key={project.id}
            project={project}
            active={activeId === project.id}
            open={() => open(project.id)}
            save={(changes) => save(project.id, changes)}
            remove={() => remove(project)}
          />
        ))}
      </div>
      {remaining.length > 0 && (
        <button
          type="button"
          className="nav-link text-sm text-muted"
          aria-expanded={expanded}
          aria-controls={listId}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? "Mostrar menos" : `Mostrar más (${remaining.length})`}
        </button>
      )}
    </nav>
  );
}
