import {
  boardColumns,
  columnIcons,
  columnProperty,
  defaultColumns,
  isProjectColor,
  statuses,
  taskColumn,
  type BoardColumn,
  type BoardData,
  type Id,
  type Item,
  type Json,
  type Replica,
  type TaskTag,
} from "@organify/core";
import { generateKeyBetween, generateNKeysBetween } from "fractional-indexing";
import { v7 } from "uuid";
import {
  materialize,
  mergeReplica,
  propertyPrefix,
  record,
  recordField,
  type JournalTables,
} from "./journal";
import type { TaskRepositories } from "./index";

const prefix = "board/";
const tagEntity = prefix + "tags";
const columnEntity = (projectId?: Id) => prefix + (projectId ?? "all");
const base = (id: Id) => defaultColumns.find((c) => c.id === id);
export function validTag(value: unknown): value is TaskTag {
  const tag = value as TaskTag;
  return (
    !!tag &&
    typeof tag.id === "string" &&
    !!tag.id &&
    typeof tag.name === "string" &&
    !!tag.name.trim() &&
    tag.name.length <= 48 &&
    isProjectColor(tag.color)
  );
}
export function validColumn(value: unknown): value is BoardColumn {
  const c = value as BoardColumn;
  if (
    !validTag(c) ||
    !statuses.includes(c.status) ||
    !columnIcons.includes(c.icon) ||
    typeof c.order !== "string" ||
    !/^([a-zA-Z][a-zA-Z0-9]+)$/.test(c.order)
  )
    return false;
  try {
    generateKeyBetween(c.order, null);
  } catch {
    return false;
  }
  return (
    (!base(c.id) || (c.status === c.id && !c.archived)) &&
    (c.limit === undefined ||
      (Number.isInteger(c.limit) && c.limit > 0 && c.limit <= 999)) &&
    (c.archived === undefined || typeof c.archived === "boolean") &&
    (c.sort === undefined || c.sort === "date" || c.sort === "name")
  );
}

function entries<T>(
  state: Replica | undefined,
  validate: (v: unknown) => v is T,
): T[] {
  return Object.entries(state?.fields ?? {}).flatMap(([field, { value }]) => {
    if (
      !field.startsWith("b:") ||
      !value ||
      typeof value !== "object" ||
      Array.isArray(value)
    )
      return [];
    const entry = { ...value, id: field.slice(2) };
    return validate(entry) ? [entry] : [];
  });
}
export async function readBoardData(db: JournalTables): Promise<BoardData> {
  const data: BoardData = { tags: [], boards: [] };
  for (const { key, state } of await db.replicas
    .where(":id")
    .startsWith("item:" + prefix)
    .toArray()) {
    if (key === "item:" + tagEntity)
      data.tags = entries(state, validTag).sort((a, b) =>
        a.name.localeCompare(b.name, "es"),
      );
    else {
      const columns = entries(state, validColumn);
      const id = key.slice(("item:" + prefix).length);
      if (columns.length)
        data.boards.push({ projectId: id === "all" ? undefined : id, columns });
    }
  }
  return data;
}

export async function readColumns(db: JournalTables, projectId?: Id) {
  const columns = entries(
    (await db.replicas.get("item:" + columnEntity(projectId)))?.state,
    validColumn,
  );
  return boardColumns(
    { tags: [], boards: [{ projectId, columns }] },
    projectId,
  );
}

// One protocol-1 field per definition, independent of how many cards use it.
function definitionValue(entry: TaskTag | BoardColumn): Json {
  const { name, color } = entry;
  if (!("status" in entry)) return { name, color };
  const { status, icon, order, sort, limit, archived } = entry;
  return {
    name,
    color,
    status,
    icon,
    order,
    ...(sort && { sort }),
    ...(limit && { limit }),
    ...(archived && { archived }),
  };
}
async function writeDefinition(
  db: JournalTables,
  entity: string,
  id: Id,
  definition?: TaskTag | BoardColumn,
) {
  const field = "b:" + id;
  const value = definition ? definitionValue(definition) : null;
  const prior = (await db.replicas.get("item:" + entity))?.state.fields[field]
    ?.value;
  if (JSON.stringify(prior) === JSON.stringify(value)) return;
  await mergeReplica(db, await recordField(db, entity, field, value));
}

export function newColumnProps(column: BoardColumn, projectId?: Id) {
  return base(column.id) ? {} : { [columnProperty(projectId)]: column.id };
}

export function taskTags(item: Item, tagIds?: Id[]) {
  if (!tagIds) return item.tagIds;
  const ids = [...new Set(tagIds)];
  return ids.length === item.tagIds.length &&
    ids.every((id) => item.tagIds.includes(id))
    ? item.tagIds
    : ids;
}

// Concurrent insertions can share a fractional key. Repair only the equal
// neighbours when a later insertion needs to split them.
async function insertionKey<T extends { order: string }>(
  rows: T[],
  index: number,
  change: (row: T, order: string) => Promise<void>,
) {
  const left = rows[index - 1]?.order ?? null;
  const right = rows[index]?.order ?? null;
  if (!left || left !== right) return generateKeyBetween(left, right);
  let end = index;
  while (rows[end]?.order === left) end++;
  const [key, ...others] = generateNKeysBetween(
    left,
    rows[end]?.order ?? null,
    end - index + 1,
  );
  for (const [offset, order] of others.entries())
    await change(rows[index + offset], order);
  return key;
}

export function boardRepository(
  db: JournalTables,
  transaction: <T>(fn: () => Promise<T>) => Promise<T>,
  getItem: (id: Id) => Promise<Item>,
  getProject: (id: Id) => Promise<unknown>,
): TaskRepositories["board"] {
  async function columnsFor(projectId?: Id) {
    if (projectId) await getProject(projectId);
    return readColumns(db, projectId);
  }
  async function move(
    item: Item,
    projectId: Id | undefined,
    column: BoardColumn,
    order = item.order,
    tagIds = item.tagIds,
  ) {
    if (projectId && item.projectId !== projectId)
      throw new Error("La tarea ha cambiado de proyecto.");
    if (
      item.status !== column.status ||
      item.order !== order ||
      item.tagIds !== tagIds
    ) {
      const next = { ...item, status: column.status, order, tagIds };
      await db.items.put(next);
      await record(db, "item", next, item);
    }
    const key = columnProperty(projectId);
    const value = base(column.id) ? null : column.id;
    if ((item.props[key] ?? null) !== value) {
      const op = await recordField(db, item.id, propertyPrefix + key, value);
      await materialize(db, op, await mergeReplica(db, op));
    }
  }
  return {
    saveTag(tag) {
      return transaction(async () => {
        const entry = {
          id: tag.id ?? v7(),
          name: tag.name.trim(),
          color: tag.color,
        };
        if (!validTag(entry)) throw new Error("Revisa el nombre y el color.");
        const tags = entries(
          (await db.replicas.get("item:" + tagEntity))?.state,
          validTag,
        );
        if (tag.id && !tags.some((t) => t.id === tag.id))
          throw new Error("La etiqueta ya no existe.");
        if (
          tags.some(
            (t) =>
              t.id !== entry.id &&
              t.name.toLocaleLowerCase("es") ===
                entry.name.toLocaleLowerCase("es"),
          )
        )
          throw new Error("Esa etiqueta ya existe.");
        await writeDefinition(db, tagEntity, entry.id, entry);
        return entry.id;
      });
    },
    removeTag(id) {
      return transaction(() => writeDefinition(db, tagEntity, id));
    },
    saveColumn(projectId, input, position) {
      return transaction(async () => {
        const columns = await columnsFor(projectId);
        const current = columns.find((c) => c.id === input.id);
        if (input.id && !current) throw new Error("La columna ya no existe.");
        const rest = columns.filter((c) => c !== current);
        const index = Math.max(0, Math.min(position, rest.length));
        const order =
          current && columns.indexOf(current) === index
            ? current.order
            : await insertionKey(rest, index, (other, order) =>
                writeDefinition(db, columnEntity(projectId), other.id, {
                  ...other,
                  order,
                }),
              );
        const column: BoardColumn = {
          id: current?.id ?? v7(),
          name: input.name.trim(),
          color: input.color,
          status: input.status,
          icon: input.icon,
          order,
          ...(input.limit && { limit: input.limit }),
          ...(input.sort && { sort: input.sort }),
          ...(input.archived && { archived: true }),
        };
        if (!validColumn(column))
          throw new Error("Revisa los datos de la columna.");
        if (
          rest.some((c) => c.name.toLowerCase() === column.name.toLowerCase())
        )
          throw new Error("Ya hay una columna con ese nombre.");
        if (current && current.status !== column.status) {
          for (const item of await db.items.toArray()) {
            if (
              !item.deletedAt &&
              (!projectId || item.projectId === projectId) &&
              item.props[columnProperty(projectId)] === current.id &&
              item.status === current.status
            )
              await move(item, projectId, column);
          }
        }
        if (
          !current ||
          JSON.stringify(definitionValue(current)) !==
            JSON.stringify(definitionValue(column))
        )
          await writeDefinition(db, columnEntity(projectId), column.id, column);
        return column.id;
      });
    },
    removeColumn(projectId, id, destination) {
      return transaction(async () => {
        const columns = await columnsFor(projectId);
        const source = columns.find((c) => c.id === id);
        if (!source || base(id))
          throw new Error("No se puede eliminar la columna.");
        if (destination && destination !== source.status) {
          const target = columns.find(
            (c) => c.id === destination && c.id !== id && !c.archived,
          );
          if (!target)
            throw new Error("La columna de destino no está disponible.");
          for (const item of await db.items.toArray()) {
            if (
              !item.deletedAt &&
              (!projectId || item.projectId === projectId) &&
              item.props[columnProperty(projectId)] === id &&
              item.status === source.status
            )
              await move(item, projectId, target);
          }
        }
        // The default destination follows from status, without per-card writes.
        await writeDefinition(db, columnEntity(projectId), id);
      });
    },
    place(id, projectId, columnId, relative, tagIds) {
      return transaction(async () => {
        const item = await getItem(id);
        const columns = await columnsFor(projectId);
        const column = columns.find((c) => c.id === columnId && !c.archived);
        if (!column) throw new Error("La columna ya no está disponible.");
        const same = taskColumn(item, columns, projectId) === columnId;
        const tags = taskTags(item, tagIds);
        if (same && !relative && tags === item.tagIds) return;
        let order = item.order;
        if (relative && !column.sort && relative.id !== id) {
          const siblings = (
            await db.items.orderBy("[status+order]").toArray()
          ).filter(
            (t) =>
              !t.deletedAt &&
              t.id !== id &&
              (!projectId || t.projectId === projectId) &&
              taskColumn(t, columns, projectId) === columnId,
          );
          const anchor = siblings.findIndex((t) => t.id === relative.id);
          if (anchor >= 0) {
            const index = anchor + Number(relative.after);
            const left = siblings[index - 1]?.order ?? null,
              right = siblings[index]?.order ?? null;
            if ((left && left >= order) || (right && right <= order))
              order = await insertionKey(
                siblings,
                index,
                async (other, order) => {
                  const next = { ...other, order };
                  await db.items.put(next);
                  await record(db, "item", next, other);
                },
              );
          }
        }
        await move(item, projectId, column, order, tags);
      });
    },
  };
}

// Keep the destination's spelling and colour. A file can itself contain
// several historical ids for the same name.
export function mapTags(existing: TaskTag[], incoming: TaskTag[]) {
  const byName = new Map(
    existing.map((tag) => [tag.name.toLocaleLowerCase("es"), tag.id]),
  );
  const tags = new Map<Id, Id>();
  const added: TaskTag[] = [];
  for (const tag of incoming) {
    const name = tag.name.trim();
    const key = name.toLocaleLowerCase("es");
    let id = byName.get(key);
    if (!id) {
      id = v7();
      byName.set(key, id);
      added.push({ id, name, color: tag.color });
    }
    tags.set(tag.id, id);
  }
  return { tags, added };
}

export async function importBoardData(
  db: JournalTables,
  data: BoardData,
  projects: Map<Id, Id>,
) {
  const existing = await readBoardData(db);
  const { tags, added } = mapTags(existing.tags, data.tags);
  const refs = new Map<string, Id>();
  for (const tag of added) await writeDefinition(db, tagEntity, tag.id, tag);
  for (const board of data.boards) {
    const projectId = board.projectId
      ? projects.get(board.projectId)
      : undefined;
    if (board.projectId && !projectId) continue;
    for (const c of board.columns) {
      // An import into an existing workspace must not replace its shared defaults.
      if (
        !projectId &&
        base(c.id) &&
        existing.boards.some(
          (b) => !b.projectId && b.columns.some((x) => x.id === c.id),
        )
      )
        continue;
      const id = base(c.id) ? c.id : v7();
      refs.set(c.id, id);
      await writeDefinition(db, columnEntity(projectId), id, c);
    }
  }
  return { tags, refs };
}
