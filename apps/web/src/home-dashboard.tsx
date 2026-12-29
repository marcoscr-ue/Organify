import { msg, locale } from "./i18n";
import { Dropdown } from "@/components/ui/dropdown";
import { Children, useEffect, useRef, useState, type ReactNode } from "react";
import type {
  CalendarEvent,
  EventOccurrence,
  Item,
  Project,
} from "@organify/core";
import { Button } from "@/components/ui/button";
import { InterfaceIcon } from "./interface-icon";
import { TaskWidget, AgendaWidget } from "./dashboard-lists";
import type { Overview } from "./workspace-overview";
import type { ConnectedWorkspace } from "./workspace-connection";
import { OrderDialog, OrderList } from "./order-dialog";
import { toggleId } from "./sidebar-projects";
import type { DashboardWidgetId, ViewPreferences } from "./view-preferences";
import type { TaskRepositories } from "@organify/storage";
import { CoverImage } from "./appearance-fields";
import { ProjectDialog } from "./project-navigation";
import { CardMenu } from "./card-menu";
import { CardDescription } from "./card-description";
import {
  useWorkspaceAppearance,
  WorkspaceAppearanceDialog,
} from "./workspace-appearance";

function SectionPreferences({
  label,
  rows,
  onChange,
}: {
  label: string;
  rows: number;
  onChange: (rows: number) => void;
}) {
  return (
    <Dropdown className="dashboard-customizer">
      <summary
        className="topbar-button gap-2 px-3"
        aria-label={msg("Preferences for {0}", label)}
      >
        <InterfaceIcon name="filter" />
        {msg("Preferences")}
      </summary>
      <div className="dashboard-customizer-popover">
        <label className="flex-wrap justify-between">
          {msg("Visible rows")}
          <select
            className="field"
            aria-label={msg("Visible rows for {0}", label)}
            value={rows}
            onChange={(event) => onChange(Number(event.target.value))}
          >
            <option value={0}>{msg("No limit")}</option>
            {[1, 2, 3, 4, 5].map((count) => (
              <option key={count} value={count}>
                {count} {count === 1 ? msg("row") : msg("rows")}
              </option>
            ))}
          </select>
        </label>
      </div>
    </Dropdown>
  );
}

function LimitedCardGrid({
  rows,
  label,
  children,
}: {
  rows: number;
  label: string;
  children: ReactNode;
}) {
  const grid = useRef<HTMLDivElement>(null);
  const [columns, setColumns] = useState(1);
  const [expanded, setExpanded] = useState(false);
  const cards = Children.toArray(children);
  useEffect(() => {
    const element = grid.current;
    if (!element) return;
    const observer = new ResizeObserver(() => {
      const tracks = getComputedStyle(element).gridTemplateColumns.split(" ");
      setColumns(Math.max(1, tracks.length));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const limit = rows ? rows * columns : cards.length;
  return (
    <>
      <div
        ref={grid}
        className="dashboard-card-grid"
        role="list"
        aria-label={label}
      >
        {expanded ? cards : cards.slice(0, limit)}
      </div>
      {cards.length > limit && (
        <button
          type="button"
          className="dashboard-widget-link mt-3"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? msg("Show less") : msg("View all ({0})", cards.length)}
        </button>
      )}
    </>
  );
}

const widgetLabels: Record<DashboardWidgetId, string> = {
  today: msg("Tasks for today"),
  "in-progress": msg("In progress"),
  agenda: msg("Agenda"),
  routines: msg("Pending routines"),
  calendar: msg("Calendar"),
};

type PanelPreferences = Pick<
  ViewPreferences,
  "dashboardWidgets" | "dashboardWidgetOrder" | "save"
>;

function WidgetOrderDialog({
  preferences,
  close,
}: {
  preferences: PanelPreferences;
  close: () => void;
}) {
  const [order, setOrder] = useState(preferences.dashboardWidgetOrder);
  const [hidden, setHidden] = useState(() =>
    order.filter((id) => !preferences.dashboardWidgets.includes(id)),
  );
  return (
    <OrderDialog
      title={msg("Customize dashboard")}
      description={msg(
        "Select modules to show. Drag or use arrows to reorder them.",
      )}
      close={close}
      save={() =>
        preferences.save({
          dashboardWidgetOrder: order,
          dashboardWidgets: order.filter((id) => !hidden.includes(id)),
        })
      }
    >
      <OrderList
        label={msg("Module order")}
        entries={order.map((id) => ({
          id,
          name: widgetLabels[id],
          checkbox: true,
        }))}
        hidden={hidden}
        toggle={(id) => setHidden(toggleId(hidden, id))}
        reorder={setOrder}
      />
    </OrderDialog>
  );
}

const weekdayFormat = new Intl.DateTimeFormat(locale, {
  weekday: "narrow",
  timeZone: "UTC",
});
const weekdayLabels = Array.from({ length: 7 }, (_, i) =>
  weekdayFormat.format(Date.UTC(2024, 0, 1 + i)),
);
const monthFormat = new Intl.DateTimeFormat(locale, {
  month: "long",
  year: "numeric",
});

function WorkspaceCard({
  name,
  description,
  ownerLabel,
  selected,
  repositories,
  coverIndex,
  onClick,
  onSelect,
  autoScrollDescriptions,
  cleanWorkspaceCovers,
}: {
  name: string;
  description: string;
  ownerLabel: string;
  selected: boolean;
  repositories: TaskRepositories;
  coverIndex: number;
  onClick: () => void;
  onSelect: () => void;
  autoScrollDescriptions: boolean;
  cleanWorkspaceCovers: boolean;
}) {
  const read = useWorkspaceAppearance(repositories);
  const appearance = read?.appearance;
  const [editing, setEditing] = useState(false);
  return (
    <div
      className={`dashboard-card group workspace-card relative ${cleanWorkspaceCovers ? "workspace-cover-clean" : ""}`}
      data-selected={selected}
    >
      <button
        type="button"
        className="dashboard-card-open"
        aria-label={msg("Enter {0}", name)}
        onClick={onClick}
      />
      <div
        className={`dashboard-cover workspace-cover cover-variant-${coverIndex} pointer-events-none`}
      >
        <CoverImage
          image={appearance?.coverImage}
          fallback="workspace"
          frame={appearance?.coverFrame}
        />
        <span className="dashboard-cover-wash" />
        {!cleanWorkspaceCovers && (
          <span className="dashboard-cover-badge">
            <InterfaceIcon name="board" />
            {ownerLabel}
          </span>
        )}
      </div>
      <div className="dashboard-card-copy pointer-events-none">
        <div className="flex min-w-0 items-center gap-2">
          <span className="dashboard-card-title min-w-0 flex-1">{name}</span>
          <CardMenu
            name={name}
            customize={() => setEditing(true)}
            disabled={!appearance}
            select={onSelect}
            selected={selected}
          />
        </div>
        <CardDescription
          text={appearance?.description ?? description}
          scroll={autoScrollDescriptions}
        />
      </div>
      <button
        type="button"
        className="dashboard-space-select"
        aria-pressed={selected}
        aria-label={msg("Select {0} and stay on Home", name)}
        title={
          selected
            ? msg("{0}: selected workspace", name)
            : msg("Select {0} without leaving Home", name)
        }
        onClick={onSelect}
      >
        <InterfaceIcon name="check" className="size-3.5" />
        {selected && !cleanWorkspaceCovers && <span>{msg("Active")}</span>}
      </button>
      {read?.error && (
        <p role="alert" className="px-4 pb-2 text-xs text-danger">
          {msg("Could not load customization.")}
        </p>
      )}
      {editing && appearance && (
        <WorkspaceAppearanceDialog
          name={name}
          initial={appearance}
          save={(changes) => repositories.workspace.update(changes)}
          close={() => setEditing(false)}
        />
      )}
    </div>
  );
}

function ProjectCard({
  project,
  workspaceName,
  items,
  onClick,
  repositories,
  autoScrollDescriptions,
  showTaskCounts,
  remove,
}: {
  project: Project;
  workspaceName?: string;
  items: Item[];
  onClick: () => void;
  repositories: TaskRepositories;
  autoScrollDescriptions: boolean;
  showTaskCounts: boolean;
  remove: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const projectItems = items.filter((item) => item.projectId === project.id);
  const openItems = projectItems.filter((item) => item.status !== "done");
  const taskSummary = `${projectItems.length} ${projectItems.length === 1 ? msg("task") : msg("tasks")} · ${openItems.length} ${openItems.length === 1 ? msg("pending") : msg("pending tasks")}`;
  const description =
    !showTaskCounts && projectItems.length
      ? taskSummary
      : msg("A workspace for this project");

  return (
    <div className="dashboard-card group project-card relative">
      <button
        type="button"
        className="dashboard-card-open"
        aria-label={msg("Enter {0}", project.name)}
        onClick={onClick}
      />
      <div className="dashboard-cover project-cover pointer-events-none">
        <CoverImage
          image={project.coverImage}
          fallback="project"
          frame={project.coverFrame}
        />
        <span className="dashboard-cover-wash" />
        <span
          className="project-cover-mark"
          style={{ backgroundColor: project.color || "var(--primary)" }}
        />
      </div>
      <div className="dashboard-card-copy pointer-events-none">
        <div className="flex min-w-0 items-center gap-2">
          <span className="dashboard-card-title min-w-0 flex-1">
            {project.name}
          </span>
          <CardMenu
            name={project.name}
            customize={() => setEditing(true)}
            remove={remove}
          />
        </div>
        {workspaceName && (
          <span className="truncate text-xs font-medium text-accent-ink">
            {workspaceName}
          </span>
        )}
        <CardDescription
          text={project.description ?? description}
          scroll={autoScrollDescriptions}
        />
        {showTaskCounts && (
          <span className="block text-xs font-medium leading-5 text-muted">
            {taskSummary}
          </span>
        )}
      </div>
      {editing && (
        <ProjectDialog
          action="customize"
          project={project}
          save={(changes) => repositories.projects.update(project.id, changes)}
          close={() => setEditing(false)}
        />
      )}
    </div>
  );
}

function CalendarWidget({ now, onOpen }: { now: Date; onOpen: () => void }) {
  const firstDay = new Date(now.getFullYear(), now.getMonth(), 1);
  const leadingDays = (firstDay.getDay() + 6) % 7;
  const daysInMonth = new Date(
    now.getFullYear(),
    now.getMonth() + 1,
    0,
  ).getDate();
  const cells: { key: string; day?: number }[] = [
    ...Array.from({ length: leadingDays }, (_, index) => ({
      key: `empty-${index}`,
    })),
    ...Array.from({ length: daysInMonth }, (_, index) => ({
      day: index + 1,
      key: `day-${index + 1}`,
    })),
  ];

  return (
    <article className="dashboard-widget">
      <div className="dashboard-widget-heading">
        <div className="dashboard-widget-icon">
          <InterfaceIcon name="calendar" />
        </div>
        <div className="min-w-0">
          <h3>{msg("Calendar")}</h3>
          <p>{monthFormat.format(now)}</p>
        </div>
      </div>
      <div
        className="dashboard-calendar-grid"
        aria-label={monthFormat.format(now)}
      >
        {weekdayLabels.map((label, index) => (
          <span
            key={`${label}-${index}`}
            className="dashboard-calendar-weekday"
          >
            {label}
          </span>
        ))}
        {cells.map(({ day, key }) => (
          <span
            key={key}
            className={`dashboard-calendar-day ${day === now.getDate() ? "is-today" : ""}`}
            aria-current={day === now.getDate() ? "date" : undefined}
          >
            {day}
          </span>
        ))}
      </div>
      <button type="button" className="dashboard-widget-link" onClick={onOpen}>
        {msg("View calendar")}{" "}
        <InterfaceIcon name="chevron" className="size-3.5 -rotate-90" />
      </button>
    </article>
  );
}

export function HomeDashboard({
  cloudIntro,
  routineWidget,
  overview,
  showProjectTaskCounts,
  autoScrollDescriptions,
  cleanWorkspaceCovers,
  personalRepositories,
  repositories,
  spaces,
  selectedSpaceId,
  projects,
  items,
  todayItems,
  events,
  now,
  loading,
  error,
  panelPreferences,
  canAddWorkspace,
  onSelectSpace,
  onChangeSpace,
  onSelectProject,
  onAddWorkspace,
  onAddProject,
  onDeleteProject,
  workspaceRows,
  projectRows,
  onWorkspaceRowsChange,
  onProjectRowsChange,
  onOpenInbox,
  onOpenTask,
  onOpenEvent,
  onOpenAgenda,
  onOpenCalendar,
}: {
  cloudIntro?: ReactNode;
  routineWidget: ReactNode;
  overview?: Overview;
  showProjectTaskCounts: boolean;
  autoScrollDescriptions: boolean;
  cleanWorkspaceCovers: boolean;
  personalRepositories: TaskRepositories;
  repositories: TaskRepositories;
  spaces: ConnectedWorkspace[];
  selectedSpaceId?: string;
  projects: Project[];
  items: Item[];
  todayItems: Item[];
  events: CalendarEvent[];
  now: Date;
  loading: boolean;
  error: boolean;
  panelPreferences: PanelPreferences;
  canAddWorkspace: boolean;
  onSelectSpace: (id?: string) => void;
  onChangeSpace: (id?: string) => void;
  onSelectProject: (id: string) => void;
  onAddWorkspace: () => void;
  onAddProject: () => void;
  onDeleteProject: (project: Project) => void;
  workspaceRows: number;
  projectRows: number;
  onWorkspaceRowsChange: (rows: number) => void;
  onProjectRowsChange: (rows: number) => void;
  onOpenTask: (id: string) => void;
  onOpenInbox: (inbox: "today" | "in-progress") => void;
  onOpenEvent: (occurrence: EventOccurrence) => void;
  onOpenAgenda: () => void;
  onOpenCalendar: () => void;
}) {
  const [customizing, setCustomizing] = useState(false);
  const widgets = panelPreferences.dashboardWidgets;

  return (
    <div className="dashboard-page">
      {cloudIntro}
      <section
        className="dashboard-section"
        aria-labelledby="workspace-section-title"
      >
        <div className="dashboard-section-heading">
          <div>
            <p className="dashboard-eyebrow">{msg("YOUR TEAM AND IDEAS")}</p>
            <h2 id="workspace-section-title">{msg("Workspaces")}</h2>
          </div>
          <div className="dashboard-actions">
            <SectionPreferences
              label={msg("Workspaces")}
              rows={workspaceRows}
              onChange={onWorkspaceRowsChange}
            />
            <Button
              type="button"
              className="gap-2"
              onClick={onAddWorkspace}
              title={
                !canAddWorkspace
                  ? msg("Connect an account to add shared workspaces")
                  : undefined
              }
            >
              <InterfaceIcon name="plus" data-icon="inline-start" />
              {msg("Add workspace")}
            </Button>
          </div>
        </div>
        <LimitedCardGrid
          key={`spaces-${workspaceRows}`}
          rows={workspaceRows}
          label={msg("Your workspaces")}
        >
          <div role="listitem">
            <WorkspaceCard
              autoScrollDescriptions={autoScrollDescriptions}
              cleanWorkspaceCovers={cleanWorkspaceCovers}
              name={msg("Personal")}
              description={msg("Your private space for everyday tasks.")}
              ownerLabel={msg("Only you")}
              selected={!selectedSpaceId}
              repositories={personalRepositories}
              coverIndex={0}
              onClick={() => onSelectSpace(undefined)}
              onSelect={() => onChangeSpace(undefined)}
            />
          </div>
          {spaces.map((space, index) => (
            <div role="listitem" key={space.membershipId}>
              <WorkspaceCard
                autoScrollDescriptions={autoScrollDescriptions}
                cleanWorkspaceCovers={cleanWorkspaceCovers}
                name={space.name}
                description={
                  space.owner
                    ? msg("Coordinate your team's work and projects.")
                    : msg("A shared workspace for collaboration and planning.")
                }
                ownerLabel={
                  space.owner
                    ? msg("You own this workspace")
                    : msg("Shared with you")
                }
                selected={selectedSpaceId === space.id}
                repositories={space.repositories}
                coverIndex={(index + 1) % 3}
                onClick={() => onSelectSpace(space.id)}
                onSelect={() => onChangeSpace(space.id)}
              />
            </div>
          ))}
        </LimitedCardGrid>
        {loading && (
          <p className="dashboard-inline-note" role="status">
            {msg("Loading workspaces…")}
          </p>
        )}
        {error && (
          <p className="dashboard-inline-note" role="status">
            {msg("Could not update shared workspaces.")}
          </p>
        )}
      </section>

      <section
        className="dashboard-section"
        aria-labelledby="projects-section-title"
      >
        <div className="dashboard-section-heading">
          <div>
            <h2 id="projects-section-title">{msg("Projects")}</h2>
          </div>
          <span className="dashboard-section-meta ml-auto self-center">
            {projects.length}{" "}
            {projects.length === 1 ? msg("project") : msg("projects")}
          </span>
          <div className="dashboard-actions">
            <SectionPreferences
              label={msg("Projects")}
              rows={projectRows}
              onChange={onProjectRowsChange}
            />
            <Button type="button" className="gap-2" onClick={onAddProject}>
              <InterfaceIcon name="plus" data-icon="inline-start" />
              {msg("Add project")}
            </Button>
          </div>
        </div>
        {projects.length ? (
          <LimitedCardGrid
            key={`projects-${selectedSpaceId}-${projectRows}`}
            rows={projectRows}
            label={
              overview
                ? msg("Projects in all workspaces")
                : msg("Projects in this workspace")
            }
          >
            {projects.map((project) => {
              const source = overview?.projects.get(project.id);
              return (
                <div role="listitem" key={project.id}>
                  <ProjectCard
                    showTaskCounts={showProjectTaskCounts}
                    autoScrollDescriptions={autoScrollDescriptions}
                    project={source?.project ?? project}
                    workspaceName={source?.space.name}
                    repositories={source?.space.repositories ?? repositories}
                    items={source?.space.snapshot.items ?? items}
                    onClick={() => onSelectProject(project.id)}
                    remove={() => onDeleteProject(project)}
                  />
                </div>
              );
            })}
          </LimitedCardGrid>
        ) : (
          <div className="dashboard-empty-projects">
            <span className="dashboard-empty-icon">
              <InterfaceIcon name="board" />
            </span>
            <div>
              <h3>
                {overview
                  ? msg("No projects yet")
                  : msg("No projects in this workspace yet")}
              </h3>
              <p>
                {msg(
                  "When you create a project, it will appear here with its tasks.",
                )}
              </p>
            </div>
          </div>
        )}
      </section>

      <section
        className="dashboard-section dashboard-personal-section"
        aria-labelledby="personal-panel-title"
      >
        <div className="dashboard-section-heading">
          <div>
            <p className="dashboard-eyebrow">{msg("YOUR VIEW, YOUR PACE")}</p>
            <h2 id="personal-panel-title">{msg("Your personal dashboard")}</h2>
          </div>
          <button
            type="button"
            className="topbar-button min-h-11 gap-2 px-3"
            aria-haspopup="dialog"
            onClick={() => setCustomizing(true)}
          >
            <InterfaceIcon name="brush" />
            {msg("Customize")}
          </button>
          {customizing && (
            <WidgetOrderDialog
              preferences={panelPreferences}
              close={() => setCustomizing(false)}
            />
          )}
        </div>
        {widgets.length ? (
          <div className="dashboard-widget-grid" data-count={widgets.length}>
            {widgets.map((widget) => (
              <div key={widget}>
                {widget === "today" && (
                  <TaskWidget
                    title={msg("Tasks for today")}
                    items={todayItems}
                    now={now}
                    inbox="today"
                    overview={overview}
                    onOpenTask={onOpenTask}
                    onOpen={() => onOpenInbox("today")}
                  />
                )}
                {widget === "in-progress" && (
                  <TaskWidget
                    title={msg("In progress")}
                    items={items}
                    now={now}
                    inbox="in-progress"
                    overview={overview}
                    onOpenTask={onOpenTask}
                    onOpen={() => onOpenInbox("in-progress")}
                  />
                )}
                {widget === "agenda" && (
                  <AgendaWidget
                    events={events}
                    now={now}
                    overview={overview}
                    onOpenEvent={onOpenEvent}
                    onOpen={onOpenAgenda}
                  />
                )}
                {widget === "routines" && routineWidget}
                {widget === "calendar" && (
                  <CalendarWidget now={now} onOpen={onOpenCalendar} />
                )}
              </div>
            ))}
          </div>
        ) : (
          <div className="dashboard-empty-widgets">
            <p>
              {msg("Your dashboard is empty. Add a module to get started.")}
            </p>
            <Button
              type="button"
              className="border border-line bg-paper text-foreground hover:bg-panel"
              onClick={() =>
                panelPreferences.save({ dashboardWidgets: ["today"] })
              }
            >
              {msg("Add tasks for today")}
            </Button>
          </div>
        )}
      </section>
    </div>
  );
}
