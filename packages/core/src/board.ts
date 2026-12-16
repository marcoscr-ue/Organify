import type { Id, Item, Status } from "./index";

export interface TaskTag {
  id: Id;
  name: string;
  color: string;
}
export const columnIcons = [
  "dot",
  "inbox",
  "clock",
  "check",
  "flame",
  "calendar",
  "sparkles",
  "brush",
] as const;
export interface BoardColumn extends TaskTag {
  status: Status;
  order: string;
  icon: (typeof columnIcons)[number];
  limit?: number;
  sort?: "name" | "date";
  archived?: boolean;
}
export interface BoardData {
  tags: TaskTag[];
  boards: { projectId?: Id; columns: BoardColumn[] }[];
}
export const defaultColumns: BoardColumn[] = [
  {
    id: "todo",
    name: "Pendiente",
    color: "#7889a5",
    status: "todo",
    icon: "inbox",
    order: "a0",
  },
  {
    id: "doing",
    name: "En curso",
    color: "#6564df",
    status: "doing",
    icon: "clock",
    order: "a1",
  },
  {
    id: "done",
    name: "Hecha",
    color: "#15a476",
    status: "done",
    icon: "check",
    order: "a2",
  },
];

export function boardColumns(data: BoardData, projectId?: Id) {
  const overrides =
    data.boards.find((board) => board.projectId === projectId)?.columns ?? [];
  const columns = new Map(defaultColumns.map((c) => [c.id, c]));
  for (const column of overrides) columns.set(column.id, column);
  return [...columns.values()].sort((a, b) =>
    a.order === b.order ? (a.id < b.id ? -1 : 1) : a.order < b.order ? -1 : 1,
  );
}
export function columnProperty(projectId?: Id) {
  return projectId ? "projectColumn" : "boardColumn";
}
// A legacy client can change status without knowing about the board.
// Never hide a card when a reference is stale, archived or not downloaded yet.
export function taskColumn(item: Item, columns: BoardColumn[], projectId?: Id) {
  const id = item.props[columnProperty(projectId)];
  return (
    columns.find((c) => c.id === id && !c.archived && c.status === item.status)
      ?.id ?? item.status
  );
}
