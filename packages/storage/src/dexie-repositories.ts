import * as Y from "yjs";
import {
  incomingFields,
  moveOperations,
  moveRevision,
  visibleDocument,
  type MoveRequest,
  type MoveBatch,
} from "./task-move";
import {
  boardRepository,
  importBoardData,
  readBoardData,
  readColumns,
  newColumnProps,
  taskTags,
} from "./board-journal";
import Dexie, { liveQuery, type Table } from "dexie";
import { generateKeyBetween } from "fractional-indexing";
import { v7 } from "uuid";
import type {
  Id,
  Item,
  Json,
  Project,
  Op,
  Replica,
  RoutineSchedule,
  EventInput,
  EventException,
} from "@organify/core";
import {
  cleanAppearance,
  isEventSchedule,
  isEventOccurrenceStart,
  isEventReminder,
  isProjectColor,
  isRoutineSchedule,
  routineDate,
  routineProgress,
  taskDuration,
  taskDurationFields,
  tickHlc,
  touchesRetired,
} from "@organify/core";
import {
  documentPrefix,
  materialize,
  mergeReplica,
  propertyPrefix,
  record,
  recordField,
} from "./journal";
import type {
  EventFutureChanges,
  EventSeriesChanges,
  SavedView,
  TaskSnapshot,
  TaskRepositories,
} from "./index";
import {
  decodeDocument,
  encodeDocument,
  type ExportSelection,
  type OrganifyTransfer,
  type TransferEvent,
} from "./transfer-format";
import { readRoutine, routineKeyPrefix } from "./routine-journal";
import {
  eventExceptionPrefix,
  eventGroupId,
  eventIdPrefix,
  eventKeyPrefix,
  eventSegmentsField,
  planEventFuture,
  planEventSeries,
  readEventGroup,
} from "./event-journal";
import {
  readAppearance,
  workspaceProfileId,
  workspaceProfileKey,
} from "./appearance-journal";

class OrganifyDatabase extends Dexie {
  declare items: Table<Item & { moveConflict?: boolean }, Id>;
  declare projects: Table<Project, Id>;
  declare settings: Table<{ key: string; value: Id }, string>;
  declare replicas: Table<{ key: string; state: Replica }, string>;
  declare outbox: Table<Op, string>;

  declare documents: Table<{ id: Id; state: Uint8Array }, Id>;
  declare views: Table<SavedView, Id>;

  constructor(name: string) {
    super(name);
    this.version(1).stores({
      items: "id, [status+order]",
      projects: "id, order",
      settings: "key",
    });
    this.version(2)
      .stores({ replicas: "key", outbox: "id" })
      .upgrade(async (tx) => {
        const tables = {
          items: tx.table<Item, Id>("items"),
          projects: tx.table<Project, Id>("projects"),
          settings: tx.table<{ key: string; value: string }, string>(
            "settings",
          ),
          replicas: tx.table<{ key: string; state: Replica }, string>(
            "replicas",
          ),
          outbox: tx.table<Op, string>("outbox"),
        };
        for (const project of await tables.projects.toArray())
          await record(tables, "project", project);
        for (const item of await tables.items.toArray())
          await record(tables, "item", item);
      });
    this.version(3).stores({ documents: "id", views: "id" });
    this.version(4)
      .stores({})
      .upgrade(async (tx) => {
        // Older clients kept color operations in the journal without displaying them.
        const projects = tx.table<Project, Id>("projects");
        const ids = await projects.toCollection().primaryKeys();
        const replicas = await tx
          .table<{ key: string; state: Replica }, string>("replicas")
          .bulkGet(ids.map((id) => `project:${id}`));
        for (const row of replicas) {
          const color = row?.state.fields.color;
          if (color && isProjectColor(color.value)) {
            await projects.update(color.entityId, { color: color.value });
          }
        }
      });
  }
}

function requiredText(value: string, message: string): string {
  const trimmed = value.trim();
  if (!trimmed) throw new Error(message);
  return trimmed;
}

function cleanSchedule(input: RoutineSchedule): RoutineSchedule {
  const schedule = {
    frequency: input.frequency,
    steps: input.steps.map(({ id, label }) => ({ id, label: label.trim() })),
  };
  if (!isRoutineSchedule(schedule))
    throw new Error("Añade al menos un paso y escribe su nombre.");
  return schedule;
}

function scheduleValue({ frequency, steps }: RoutineSchedule) {
  return { frequency, steps: steps.map(({ id, label }) => ({ id, label })) };
}

export function createTaskRepositories(
  name = "organify",
  sharedWorkspaceId?: Id,
): TaskRepositories {
  const db = new OrganifyDatabase(name);

  async function workspaceId(): Promise<Id> {
    if (sharedWorkspaceId) return sharedWorkspaceId;
    const account = await db.settings.get("account");
    if (account) return account.value;
    const existing = await db.settings.get("workspace");
    if (existing) return existing.value;
    const value = v7();
    await db.settings.add({ key: "workspace", value });
    return value;
  }

  async function getProject(id: Id): Promise<Project> {
    const project = await db.projects.get(id);
    if (!project || project.deletedAt || project.archived) {
      throw new Error("El proyecto ya no está disponible.");
    }
    const replica = await db.replicas.get(`project:${id}`);
    return { ...project, ...readAppearance(replica?.state) };
  }

  async function getItem(id: Id): Promise<Item> {
    const item = await db.items.get(id);
    if (!item || item.deletedAt)
      throw new Error("La tarea ya no está disponible.");
    return item;
  }

  async function nextOrder(status: Item["status"]): Promise<string> {
    const last = await db.items
      .where("[status+order]")
      .between([status, Dexie.minKey], [status, Dexie.maxKey])
      .last();
    return generateKeyBetween(last?.order ?? null, null);
  }

  const writeTables = [
    db.items,
    db.projects,
    db.settings,
    db.replicas,
    db.outbox,
    db.documents,
  ];
  async function applyDocument(id: Id, encoded: string) {
    const bytes = decodeDocument(encoded);
    const existing = await db.documents.get(id);
    const state = Y.mergeUpdates(existing ? [existing.state, bytes] : [bytes]);
    await db.documents.put({ id, state });
  }

  async function applyOperations(ops: Op[], cursor: string) {
    let clock = (await db.settings.get("clock"))?.value;
    const touched = new Set<Id>();
    for (const op of ops) {
      clock = tickHlc(Date.now(), clock, op.hlc);
      if (
        op.kind === "set" &&
        op.entity === "item" &&
        op.field.startsWith(documentPrefix)
      ) {
        if (typeof op.value !== "string")
          throw new Error("Actualización de documento inválida.");
        await applyDocument(op.entityId, op.value);
        touched.add(op.entityId);
      } else {
        const state = await mergeReplica(db, op);
        await materialize(db, op, state);
        if (state.deletion?.moveRevision) touched.add(op.entityId);
      }
    }
    // A disconnected peer may have changed only the note. Such updates do
    // not pass through materialize, so check both kinds after the entire page.
    for (const row of await db.replicas.bulkGet(
      [...touched].map((id) => "item:" + id),
    )) {
      const deletion = row?.state.deletion;
      if (
        !row ||
        !deletion?.moveRevision ||
        row.state.fields["move:keep"]?.value === deletion.id
      )
        continue;
      const id = deletion.entityId;
      const document = await db.documents.get(id);
      const conflict =
        moveRevision(row.state, document?.state) !== deletion.moveRevision;
      await db.items.update(id, { moveConflict: conflict || undefined });
    }
    if (clock) await db.settings.put({ key: "clock", value: clock });
    await db.settings.put({ key: "cursor", value: cursor });
  }

  async function generation() {
    return Number((await db.settings.get("purgeGeneration"))?.value ?? 0);
  }

  async function writeDocument(id: Id, encoded: string) {
    await applyDocument(id, encoded);
    await recordField(db, id, documentPrefix + v7(), encoded);
  }

  async function readTaskForMove(id: Id) {
    const item = await getItem(id);
    const document = await db.documents.get(id);
    const { tags } = await readBoardData(db);
    const state = (await db.replicas.get("item:" + id))?.state;
    if (!state)
      throw new Error("No se pudo verificar el historial de la tarea.");
    const selected = tags.filter((tag) => item.tagIds.includes(tag.id));
    return {
      data: {
        item,
        tags: selected,
        document: document && visibleDocument(document.state),
      },
      revision: moveRevision(state, document?.state),
      tags: JSON.stringify(selected.map((t) => [t.id, t.name, t.color]).sort()),
    };
  }

  // Reserve only logical time. The two batches must never enter independent
  // outboxes. Both arrive via normal pull after the server commits them.
  async function prepareBatch(
    request: MoveRequest,
    fields?: ReturnType<typeof incomingFields>,
  ): Promise<MoveBatch> {
    const [device, cursor, clock] = await db.settings.bulkGet([
      "device",
      "cursor",
      "clock",
    ]);
    if (!device || (await db.outbox.count()))
      throw new Error("Quedan cambios por sincronizar.");
    const ops = moveOperations(device.value, clock?.value, request, fields);
    await db.settings.put({ key: "clock", value: ops[ops.length - 1].hlc });
    return {
      device: device.value,
      cursor: cursor?.value ?? "0",
      generation: await generation(),
      ops,
    };
  }

  function removeItems(ids: readonly Id[], requiredStatus?: Item["status"]) {
    return db.transaction("rw", writeTables, async () => {
      const deletedAt = new Date().toISOString();
      const removed: Id[] = [];
      for (const id of ids) {
        const item = await db.items.get(id);
        if (!item || item.deletedAt) continue;
        // A task can be reopened while the confirmation dialog is open.
        if (requiredStatus !== undefined && item.status !== requiredStatus)
          continue;
        const next = { ...item, deletedAt };
        await db.items.put(next);
        await record(db, "item", next, item);
        removed.push(id);
      }
      return removed;
    });
  }

  async function getRoutine(id: Id) {
    const key = "item:" + id;
    const row =
      key.startsWith(routineKeyPrefix) && (await db.replicas.get(key));
    const routine = row && readRoutine(key, row.state);
    if (!routine) throw new Error("La rutina ya no está disponible.");
    return routine;
  }

  async function setRoutineField(id: Id, field: string, value: Json) {
    await mergeReplica(
      db,
      await recordField(db, id, "routine:" + field, value),
    );
  }

  async function getEventGroup(id: Id) {
    const key = "item:" + eventGroupId(id);
    const row = key.startsWith(eventKeyPrefix) && (await db.replicas.get(key));
    const group = row && readEventGroup(key, row.state);
    if (!group) throw new Error("El evento ya no está disponible.");
    return group;
  }

  async function getSingleEvent(id: Id) {
    const group = await getEventGroup(id);
    const event = group.events.find((entry) => entry.id === id);
    if (!event) throw new Error("El evento ya no está disponible.");
    if (event.recurrence)
      throw new Error("Elige el alcance del cambio en la serie.");
    return { event, group };
  }

  async function getOccurrence(id: Id, originalStart: string) {
    const group = await getEventGroup(id);
    const index = group.events.findIndex((event) => event.id === id);
    const event = group.events[index];
    const segment = group.segments[index];
    if (!event || !segment || !isEventOccurrenceStart(event, originalStart))
      throw new Error("Esta ocurrencia ya no pertenece a la serie.");
    return {
      source: segment.source,
      previous: event.exceptions?.[originalStart] ?? {},
    };
  }

  async function setExceptionField(
    id: Id,
    source: string,
    start: string,
    field: string,
    value: Json,
  ) {
    await mergeReplica(
      db,
      await recordField(
        db,
        eventGroupId(id),
        `${eventExceptionPrefix}${source ? source + "/" : ""}${start}/${field}`,
        value,
      ),
    );
  }

  async function setEventField(id: Id, field: string, value: Json) {
    await mergeReplica(db, await recordField(db, id, "event:" + field, value));
  }

  function cleanEvent(input: EventInput) {
    const title = requiredText(
      input.title,
      "Escribe un título para el evento.",
    );
    const { timing, recurrence, color, reminderMinutes } = input;
    const notes = input.notes.trim();
    if (!isEventSchedule({ timing, recurrence }))
      throw new Error(
        "Comprueba las fechas, las horas y la repetición del evento.",
      );
    if (color !== null && !isProjectColor(color))
      throw new Error("El color del evento no es válido.");
    if (reminderMinutes !== undefined && !isEventReminder(reminderMinutes))
      throw new Error("El recordatorio del evento no es válido.");
    return {
      title,
      notes,
      color,
      timing,
      recurrence,
      ...(reminderMinutes !== undefined && { reminderMinutes }),
    };
  }

  async function saveEvent(id: Id, input: EventInput, previous?: EventInput) {
    const { title, notes, color, timing, recurrence, reminderMinutes } =
      cleanEvent(input);
    const schedule = { timing, recurrence };
    if (
      !previous ||
      JSON.stringify(schedule) !==
        JSON.stringify({
          timing: previous.timing,
          recurrence: previous.recurrence,
        })
    )
      await setEventField(id, "schedule", schedule);
    if (title !== previous?.title) await setEventField(id, "title", title);
    if (notes !== (previous?.notes ?? ""))
      await setEventField(id, "notes", notes);
    if (color !== (previous?.color ?? null))
      await setEventField(id, "color", color);
    if ((reminderMinutes ?? null) !== (previous?.reminderMinutes ?? null))
      await setEventField(id, "reminderMinutes", reminderMinutes ?? null);
  }

  async function writeEventSegments(id: Id, segments: Json) {
    await mergeReplica(
      db,
      await recordField(db, eventGroupId(id), eventSegmentsField, segments),
    );
  }

  async function planFuture(
    id: Id,
    start: string,
    changes: EventFutureChanges | null,
  ) {
    const group = await getEventGroup(id);
    return planEventFuture(
      group,
      id,
      start,
      changes,
      `${eventGroupId(id)}/${v7()}`,
    );
  }

  async function planSeries(id: Id, changes: EventSeriesChanges | null) {
    return planEventSeries(await getEventGroup(id), id, changes, v7());
  }

  async function readProjects(includeArchived = false) {
    const projects = (await db.projects.orderBy("order").toArray()).filter(
      (project) => !project.deletedAt && (includeArchived || !project.archived),
    );
    return Promise.all(
      projects.map(async (project) => ({
        ...project,
        ...readAppearance(
          (await db.replicas.get(`project:${project.id}`))?.state,
        ),
      })),
    );
  }

  async function readTasks() {
    const tasks = await db.items.orderBy("[status+order]").toArray();
    return {
      items: tasks.filter((item) => !item.deletedAt),
      moveConflicts: tasks.filter((item) => item.moveConflict),
    };
  }

  async function readRoutines() {
    const rows = await db.replicas
      .where(":id")
      .startsWith(routineKeyPrefix)
      .toArray();
    return rows.flatMap(({ key, state }) => readRoutine(key, state) ?? []);
  }

  async function readEventGroups() {
    const rows = await db.replicas
      .where(":id")
      .startsWith(eventKeyPrefix)
      .toArray();
    return rows.flatMap(({ key, state }) => readEventGroup(key, state) ?? []);
  }

  function writeTransferFile(
    workspaceName: string,
    selection: ExportSelection,
  ) {
    return db.transaction(
      "r",
      db.items,
      db.projects,
      db.replicas,
      db.documents,
      async (): Promise<OrganifyTransfer> => {
        const [projects, { items: tasks }, routines, groups] =
          await Promise.all([
            readProjects(true),
            readTasks(),
            readRoutines(),
            readEventGroups(),
          ]);
        const events: TransferEvent[] = groups.flatMap(
          ({ root, events, revision }) => {
            const [first] = events;
            if (!first) return [];
            const { groupId, ...base } = root;
            const { projectId } = first;
            return {
              ...base,
              projectId: projectId ?? undefined,
              ...(groupId && revision
                ? {
                    segments: events.map(
                      ({
                        title,
                        notes,
                        color,
                        timing,
                        recurrence,
                        reminderMinutes,
                        exceptions,
                        duration,
                        from,
                        before,
                      }) => ({
                        title,
                        notes,
                        color,
                        timing,
                        recurrence,
                        reminderMinutes,
                        exceptions,
                        duration,
                        from: from ?? null,
                        before: before ?? null,
                      }),
                    ),
                  }
                : { exceptions: first.exceptions }),
            };
          },
        );

        const projectIds = new Set(
          selection.kind === "project" ? [selection.id] : [],
        );
        if (
          selection.kind === "project" &&
          !projects.some(({ id }) => id === selection.id)
        )
          throw new Error("El proyecto seleccionado ya no está disponible.");

        function selected<T extends { id: string; projectId?: string }>(
          entries: T[],
          type: "tasks" | "routines" | "events",
        ) {
          if (selection.kind === "workspace") return entries;
          if (selection.kind === "project")
            return entries.filter(
              ({ projectId }) => projectId === selection.id,
            );
          const ids = new Set(selection[type]);
          const result = entries.filter(({ id }) => ids.has(id));
          if (result.length !== ids.size)
            throw new Error(
              "Algún elemento seleccionado ya no está disponible.",
            );
          for (const { projectId } of result)
            if (projectId) projectIds.add(projectId);
          return result;
        }

        const selectedTasks = selected(tasks, "tasks");
        const selectedRoutines = selected(routines, "routines");
        const selectedEvents = selected(events, "events");
        const selectedProjects =
          selection.kind === "workspace"
            ? projects
            : projects.filter(({ id }) => projectIds.has(id));
        const includedIds = new Set(selectedProjects.map(({ id }) => id));
        const includedProject = (id?: string) =>
          id && includedIds.has(id) ? id : undefined;
        const metadata = await readBoardData(db);
        const usedTags = new Set(selectedTasks.flatMap((t) => t.tagIds));
        const referenced = new Set(
          selectedTasks.map((t) => t.props.boardColumn),
        );
        const tags = metadata.tags.filter(
          (t) => selection.kind === "workspace" || usedTags.has(t.id),
        );
        const boards = metadata.boards.flatMap((b) => {
          if (b.projectId) return includedIds.has(b.projectId) ? [b] : [];
          const columns = b.columns.filter(
            (c) => selection.kind === "workspace" || referenced.has(c.id),
          );
          return columns.length ? [{ columns }] : [];
        });
        const documents = await db.documents.bulkGet(
          selectedTasks.map(({ id }) => id),
        );
        return {
          format: "organify",
          formatVersion: 1,
          ...(tags.length || boards.length
            ? { boardData: { tags, boards } }
            : {}),
          workspace: {
            name: workspaceName,
            ...(selection.kind === "workspace" && {
              appearance: readAppearance(
                (await db.replicas.get(workspaceProfileKey))?.state,
                "workspace:",
              ),
            }),
          },
          projects: selectedProjects.map(
            ({
              id,
              name,
              color,
              description,
              coverImage,
              coverFrame,
              archived,
            }) => ({
              id,
              name,
              color,
              description,
              coverImage,
              coverFrame,
              archived,
            }),
          ),
          tasks: selectedTasks.map(
            (
              {
                id,
                title,
                status,
                start,
                due,
                recurrence,
                allDay,
                tagIds,
                props,
                notes,
                projectId,
              },
              index,
            ) => {
              const document = documents[index];
              return {
                id,
                title,
                status,
                start,
                due,
                recurrence,
                allDay,
                tagIds,
                props,
                notes,
                projectId: includedProject(projectId),
                ...(document && { document: visibleDocument(document.state) }),
              };
            },
          ),
          routines: selectedRoutines.map((routine) => ({
            ...routine,
            projectId: includedProject(routine.projectId),
            checks: Object.fromEntries(
              Object.entries(routine.checks).map(([date, steps]) => [
                date,
                [...steps],
              ]),
            ),
          })),
          events: selectedEvents.map((event) => ({
            ...event,
            projectId: includedProject(event.projectId),
          })),
        };
      },
    );
  }

  async function importExceptions(
    id: string,
    source: string,
    exceptions: Record<string, EventException> = {},
  ) {
    for (const [start, exception] of Object.entries(exceptions)) {
      for (const field of [
        "title",
        "notes",
        "color",
        "timing",
        "cancelled",
        "reminderMinutes",
      ] as const) {
        const value = exception[field];
        if (value !== undefined)
          await setExceptionField(id, source, start, field, value);
      }
    }
  }

  function importTransferFile(file: OrganifyTransfer) {
    return db.transaction("rw", writeTables, async () => {
      const destination = await workspaceId();
      const projectIds = new Map<string, string>();
      const targetProject = (id?: string) => {
        if (id === undefined) return undefined;
        const target = projectIds.get(id);
        if (!target)
          throw new Error(
            "El archivo contiene un vínculo a un proyecto que falta.",
          );
        return target;
      };
      let projectOrder =
        (await db.projects.orderBy("order").last())?.order ?? null;
      for (const {
        id,
        name,
        color,
        archived,
        description,
        coverImage,
        coverFrame,
      } of file.projects) {
        projectOrder = generateKeyBetween(projectOrder, null);
        const project: Project = {
          id: v7(),
          workspaceId: destination,
          name,
          color,
          archived,
          order: projectOrder,
          ...cleanAppearance({ description, coverImage, coverFrame }),
        };
        projectIds.set(id, project.id);
        await db.projects.add(project);
        await record(db, "project", project);
      }
      const mapping = await importBoardData(
        db,
        file.boardData ?? { tags: [], boards: [] },
        projectIds,
      );
      for (const {
        title,
        status,
        start,
        due,
        recurrence,
        allDay,
        tagIds,
        props,
        notes,
        document,
        projectId,
      } of file.tasks) {
        const importedProps = { ...props };
        for (const key of ["boardColumn", "projectColumn"]) {
          const ref = importedProps[key];
          if (typeof ref === "string") {
            const mapped = mapping.refs.get(ref);
            if (mapped) importedProps[key] = mapped;
            else delete importedProps[key];
          }
        }
        const item: Item = {
          id: v7(),
          workspaceId: destination,
          title,
          status,
          start,
          due,
          recurrence,
          allDay,
          tagIds: [...new Set(tagIds.map((id) => mapping.tags.get(id) ?? id))],
          props: importedProps,
          notes,
          projectId: targetProject(projectId),
          order: await nextOrder(status),
        };
        await db.items.add(item);
        await record(db, "item", item);
        if (document)
          await writeDocument(
            item.id,
            visibleDocument(decodeDocument(document)),
          );
      }
      for (const routine of file.routines) {
        const id = "routine/" + v7();
        const projectId = targetProject(routine.projectId);
        if (projectId) await setRoutineField(id, "projectId", projectId);
        await setRoutineField(id, "name", routine.name);
        await setRoutineField(id, "zone", routine.timeZone);
        await setRoutineField(id, "start", routine.startsOn);
        for (const [date, schedule] of Object.entries(routine.schedules))
          await setRoutineField(
            id,
            "schedule:" + date,
            scheduleValue(schedule),
          );
        for (const [date, paused] of Object.entries(routine.pauses))
          await setRoutineField(id, "pause:" + date, paused);
        for (const [date, steps] of Object.entries(routine.checks))
          for (const step of steps)
            await setRoutineField(id, `check:${date}:${step}`, true);
      }
      for (const event of file.events) {
        const id = eventIdPrefix + v7();
        const projectId = targetProject(event.projectId);
        if (projectId) await setEventField(id, "projectId", projectId);
        await saveEvent(id, event);
        if (event.reminderMinutes === null)
          await setEventField(id, "reminderMinutes", null);
        await importExceptions(id, "", event.exceptions);
        if (event.segments) {
          const segments = [];
          for (const [index, segment] of event.segments.entries()) {
            const source = v7();
            segments.push({
              ...cleanEvent(segment),
              id: index === 0 ? id : `${id}/${v7()}`,
              source,
              from: segment.from,
              before: segment.before,
              ...(segment.duration !== undefined && {
                duration: segment.duration,
              }),
            });
            await importExceptions(id, source, segment.exceptions);
          }
          await writeEventSegments(id, segments);
        }
      }
    });
  }

  return {
    board: boardRepository(
      db,
      (fn) => db.transaction("rw", writeTables, fn),
      getItem,
      getProject,
    ),
    transfer: {
      export: writeTransferFile,
      import: importTransferFile,
      requestMove(task, destination, membership, projectId) {
        return db.transaction("rw", writeTables, async () => {
          if (destination === (sharedWorkspaceId ?? "personal"))
            throw new Error("Elige otro espacio.");
          const key = "move:" + task;
          if (await db.settings.get(key))
            throw new Error("Ya hay un traslado pendiente para esta tarea.");
          const { revision, tags, data } = await readTaskForMove(task);
          const request: MoveRequest = {
            id: v7(),
            task,
            title: data.item.title,
            copy: v7(),
            destination,
            membership,
            projectId,
            revision,
            tags,
          };
          await db.settings.add({ key, value: JSON.stringify(request) });
          return request;
        });
      },
      pendingMoves(next, error) {
        const listener = liveQuery(async () =>
          (await db.settings.where("key").startsWith("move:").toArray()).map(
            (row) => JSON.parse(row.value) as MoveRequest,
          ),
        ).subscribe({ next, error });
        return () => listener.unsubscribe();
      },
      forgetMove(request) {
        return db.transaction("rw", db.settings, async () => {
          const key = "move:" + request.task;
          const row = await db.settings.get(key);
          if (row && JSON.parse(row.value).id === request.id)
            await db.settings.delete(key);
        });
      },
      prepareMove(request) {
        return db.transaction("rw", writeTables, async () => {
          const row = await db.settings.get("move:" + request.task);
          if (!row || JSON.parse(row.value).id !== request.id)
            throw new Error("El traslado ya no está pendiente.");
          const previous = await db.replicas.get("item:" + request.task);
          if (previous?.state.deletion?.id === request.id) return;
          const { data, revision, tags } = await readTaskForMove(request.task);
          if (revision !== request.revision || tags !== request.tags)
            throw new Error(
              "La tarea ha cambiado. Revisa los cambios antes de volver a moverla.",
            );
          return { data, batch: await prepareBatch(request) };
        });
      },
      prepareIncoming(request, data) {
        return db.transaction("rw", writeTables, async () => {
          if (request.destination !== (sharedWorkspaceId ?? "personal"))
            throw new Error("El destino ha cambiado.");
          if (request.projectId) await getProject(request.projectId);
          if (await db.replicas.get("item:" + request.copy))
            throw new Error("Ya existe una copia en destino.");
          const fields = incomingFields(
            request,
            data,
            (await readBoardData(db)).tags,
            await workspaceId(),
            await nextOrder(data.item.status),
          );
          return prepareBatch(request, fields);
        });
      },
      recoverMove(id) {
        return db.transaction("rw", writeTables, async () => {
          const item = await db.items.get(id);
          const deletion = (await db.replicas.get("item:" + id))?.state
            .deletion;
          if (!item?.moveConflict || !deletion?.moveRevision)
            throw new Error("El conflicto ya no está disponible.");
          const op = await recordField(db, id, "move:keep", deletion.id);
          await materialize(db, op, await mergeReplica(db, op));
        });
      },
    },
    workspace: {
      subscribe(next, error) {
        const listener = liveQuery(async () =>
          readAppearance(
            (await db.replicas.get(workspaceProfileKey))?.state,
            "workspace:",
          ),
        ).subscribe({ next, error });
        return () => listener.unsubscribe();
      },
      update(changes) {
        const cleaned = cleanAppearance(changes);
        return db.transaction("rw", writeTables, async () => {
          const previous = readAppearance(
            (await db.replicas.get(workspaceProfileKey))?.state,
            "workspace:",
          );
          for (const field of [
            "description",
            "coverImage",
            "coverFrame",
          ] as const) {
            if (
              field in cleaned &&
              JSON.stringify(cleaned[field]) !== JSON.stringify(previous[field])
            ) {
              await mergeReplica(
                db,
                await recordField(
                  db,
                  workspaceProfileId,
                  `workspace:${field}`,
                  cleaned[field] ?? null,
                ),
              );
            }
          }
        });
      },
    },
    events: {
      create(input) {
        return db.transaction("rw", writeTables, async () => {
          const id = eventIdPrefix + v7();
          if (input.projectId) {
            await getProject(input.projectId);
            await setEventField(id, "projectId", input.projectId);
          }
          await saveEvent(id, input);
          return id;
        });
      },
      update(id, changes) {
        return db.transaction("rw", writeTables, async () => {
          const { event, group } = await getSingleEvent(id);
          const { projectId, ...eventChanges } = changes;
          if (
            projectId !== undefined &&
            projectId !== (event.projectId ?? null)
          ) {
            if (projectId !== null) await getProject(projectId);
            await setEventField(eventGroupId(id), "projectId", projectId);
          }
          if (!Object.keys(eventChanges).length) return;
          const input = { ...event, ...eventChanges, recurrence: null };
          if (!event.groupId) {
            await saveEvent(id, input, event);
            return;
          }
          const clean = cleanEvent(input);
          if (event.from && clean.timing.start < event.from)
            throw new Error("Elige un inicio a partir del día del corte.");
          await writeEventSegments(
            id,
            group.segments.map((segment) => {
              if (segment.id !== id) return segment;
              const { duration, ...definition } = segment;
              return {
                ...definition,
                ...clean,
                ...(!eventChanges.timing &&
                  duration !== undefined && { duration }),
              };
            }),
          );
        });
      },
      remove(id) {
        return db.transaction("rw", writeTables, async () => {
          const { event, group } = await getSingleEvent(id);
          if (event.groupId)
            await writeEventSegments(
              id,
              group.segments.filter((segment) => segment.id !== id),
            );
          else await setEventField(id, "removed", true);
        });
      },
      updateOccurrence(id, originalStart, changes) {
        return db.transaction("rw", writeTables, async () => {
          const { source, previous } = await getOccurrence(id, originalStart);
          if (previous.cancelled)
            throw new Error("Esta ocurrencia ya está cancelada.");
          const { title, notes, color, timing, reminderMinutes } = changes;
          if (title !== undefined && title !== previous.title)
            await setExceptionField(
              id,
              source,
              originalStart,
              "title",
              requiredText(title, "Escribe un título para el evento."),
            );
          if (notes !== undefined && notes !== previous.notes)
            await setExceptionField(
              id,
              source,
              originalStart,
              "notes",
              notes.trim(),
            );
          if (color !== undefined && color !== previous.color) {
            if (color !== null && !isProjectColor(color))
              throw new Error("El color del evento no es válido.");
            await setExceptionField(id, source, originalStart, "color", color);
          }
          if (
            reminderMinutes !== undefined &&
            reminderMinutes !== previous.reminderMinutes
          ) {
            if (!isEventReminder(reminderMinutes))
              throw new Error("El recordatorio del evento no es válido.");
            await setExceptionField(
              id,
              source,
              originalStart,
              "reminderMinutes",
              reminderMinutes,
            );
          }
          if (
            timing &&
            JSON.stringify(timing) !== JSON.stringify(previous.timing)
          ) {
            if (!isEventSchedule({ timing, recurrence: null }))
              throw new Error("Comprueba las fechas y las horas del evento.");
            await setExceptionField(
              id,
              source,
              originalStart,
              "timing",
              timing,
            );
          }
        });
      },
      cancelOccurrence(id, originalStart) {
        return db.transaction("rw", writeTables, async () => {
          const { source, previous } = await getOccurrence(id, originalStart);
          if (!previous.cancelled)
            await setExceptionField(
              id,
              source,
              originalStart,
              "cancelled",
              true,
            );
        });
      },
      async previewFuture(id, originalStart, changes) {
        return (await planFuture(id, originalStart, changes)).impact;
      },
      changeFuture(id, originalStart, changes, revision) {
        return db.transaction("rw", writeTables, async () => {
          const plan = await planFuture(id, originalStart, changes);
          if (plan.impact.revision !== revision)
            throw new Error(
              "La serie ha cambiado. Vuelve a revisar los cambios antes de confirmar.",
            );
          if (!changes || Object.keys(changes).length)
            await writeEventSegments(id, plan.segments);
        });
      },
      async previewSeries(id, changes) {
        return (await planSeries(id, changes)).impact;
      },
      changeSeries(id, changes, revision) {
        return db.transaction("rw", writeTables, async () => {
          const plan = await planSeries(id, changes);
          if (plan.impact.revision !== revision)
            throw new Error(
              "La serie ha cambiado. Vuelve a revisar los cambios antes de confirmar.",
            );
          if (!changes) {
            await setEventField(eventGroupId(id), "removed", true);
            return;
          }
          const { projectId, ...seriesChanges } = changes;
          if (projectId !== undefined) {
            if (projectId !== null) await getProject(projectId);
            await setEventField(eventGroupId(id), "projectId", projectId);
          }
          if (Object.keys(seriesChanges).length)
            await writeEventSegments(id, plan.segments);
        });
      },
    },
    routines: {
      create(input) {
        const name = requiredText(
          input.name,
          "Escribe un nombre para la rutina.",
        );
        const schedule = cleanSchedule(input);
        return db.transaction("rw", writeTables, async () => {
          const id = "routine/" + v7();
          if (input.projectId) {
            await getProject(input.projectId);
            await setRoutineField(id, "projectId", input.projectId);
          }
          const timeZone =
            Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
          const date = routineDate(Date.now(), timeZone);
          await setRoutineField(id, "name", name);
          await setRoutineField(id, "zone", timeZone);
          await setRoutineField(id, "start", date);
          await setRoutineField(
            id,
            "schedule:" + date,
            scheduleValue(schedule),
          );
          return id;
        });
      },
      update(id, changes) {
        const name =
          changes.name === undefined
            ? undefined
            : requiredText(changes.name, "Escribe un nombre para la rutina.");
        const schedule = changes.schedule && cleanSchedule(changes.schedule);
        return db.transaction("rw", writeTables, async () => {
          const routine = await getRoutine(id);
          const { cycle, nextSchedule } = routineProgress(routine, Date.now());
          if (name !== undefined && name !== routine.name)
            await setRoutineField(id, "name", name);
          const { projectId } = changes;
          if (
            projectId !== undefined &&
            projectId !== (routine.projectId ?? null)
          ) {
            if (projectId !== null) await getProject(projectId);
            await setRoutineField(id, "projectId", projectId);
          }
          if (!schedule) return;
          const next = scheduleValue(schedule);
          if (
            JSON.stringify(next) !== JSON.stringify(scheduleValue(nextSchedule))
          )
            await setRoutineField(id, "schedule:" + cycle.end, next);
        });
      },
      setPaused(id, paused) {
        return db.transaction("rw", writeTables, async () => {
          const routine = await getRoutine(id);
          const { cycle, nextPaused } = routineProgress(routine, Date.now());
          if (nextPaused !== paused)
            await setRoutineField(id, "pause:" + cycle.end, paused);
        });
      },
      setStep(id, start, step, checked) {
        return db.transaction("rw", writeTables, async () => {
          const routine = await getRoutine(id);
          const { cycle, started } = routineProgress(routine, Date.now());
          if (!started || cycle.start !== start || cycle.paused)
            throw new Error("El ciclo ha cambiado. Abre la checklist actual.");
          if (!cycle.steps.some(({ id }) => id === step))
            throw new Error("Este paso ya no está disponible.");
          if (cycle.checked.has(step) !== checked)
            await setRoutineField(id, `check:${start}:${step}`, checked);
        });
      },
      remove(id) {
        return db.transaction("rw", writeTables, async () => {
          await getRoutine(id);
          await setRoutineField(id, "removed", true);
        });
      },
    },
    documents: {
      subscribe(id, next, error) {
        const listener = liveQuery(
          async () => (await db.documents.get(id))?.state,
        ).subscribe({ next, error });
        return () => listener.unsubscribe();
      },
      append(id, update) {
        return db.transaction("rw", writeTables, async () => {
          await getItem(id);
          // A unique field lets existing clients consume the same operation format.
          await writeDocument(id, encodeDocument(update));
        });
      },
    },
    views: {
      subscribe(next, error) {
        const listener = liveQuery(() => db.views.toArray()).subscribe({
          next,
          error,
        });
        return () => listener.unsubscribe();
      },
      async save(view) {
        const name = requiredText(
          view.name,
          "Escribe un nombre para la vista.",
        );
        const id = v7();
        await db.views.add({ ...view, id, name });
        return id;
      },
      remove: (id) => db.views.delete(id),
    },
    sync: {
      async account() {
        const [account, project] = await db.settings.bulkGet([
          "account",
          "accountProject",
        ]);
        if (account)
          return { userId: account.value, projectUrl: project?.value };
      },
      tryBind(userId, projectUrl) {
        return db.transaction("rw", db.settings, async () => {
          const account = await db.settings.get("account");
          const project = await db.settings.get("accountProject");
          if (
            (account && account.value !== userId) ||
            (project && project.value !== projectUrl)
          )
            return false;
          await db.settings.bulkPut([
            { key: "account", value: userId },
            { key: "accountProject", value: projectUrl },
          ]);
          return true;
        });
      },
      pendingCount: () => db.outbox.count(),
      pending: (limit) => db.outbox.limit(limit).toArray(),
      acknowledge: (ids) => db.outbox.bulkDelete(ids),
      async cursor() {
        return (await db.settings.get("cursor"))?.value ?? "0";
      },
      checkpoint() {
        return db.transaction("rw", db.settings, db.outbox, async () => {
          const [device, cursor, retired] = await db.settings.bulkGet([
            "device",
            "cursor",
            "retired",
          ]);
          const id = device?.value ?? v7();
          if (!device) await db.settings.put({ key: "device", value: id });
          return {
            device: id,
            generation: await generation(),
            cursor: cursor?.value ?? "0",
            clean: (await db.outbox.count()) === 0,
            retired: JSON.parse(retired?.value ?? "[]") as string[],
          };
        });
      },
      recovery: async () =>
        (await db.settings.where("key").startsWith("recovery:").toArray()).map(
          (row) => row.value,
        ),
      rebuild(ops, cursor, previous, next, retired, reviewed) {
        return db.transaction("rw", writeTables, async () => {
          if ((await generation()) !== previous)
            throw new Error("Otra ventana ha actualizado el espacio.");
          const queue = await db.outbox.toArray();
          const approved = new Set(reviewed);
          if (reviewed && queue.some((op) => !approved.has(op.id)))
            throw new Error(
              "La cola ha cambiado. Vuelve a revisar los cambios pendientes.",
            );
          const keys = new Set(retired);
          const conflicts = queue.filter((op) => touchesRetired(op, keys));
          if (conflicts.length) {
            if (!reviewed)
              throw new Error(
                "Revisa los cambios pendientes en Nube y sincronización.",
              );
            // Preserve the full local context of conflicts, including dependent Yjs edits.
            const ids = [...new Set(conflicts.map((op) => op.entityId))];
            const backup = {
              operations: conflicts,
              replicas: await db.replicas.bulkGet([
                ...new Set(
                  conflicts.map((op) => op.entity + ":" + op.entityId),
                ),
              ]),
              documents: (await db.documents.bulkGet(ids)).map(
                (d) => d && { id: d.id, state: encodeDocument(d.state) },
              ),
            };
            await db.settings.add({
              key: "recovery:" + v7(),
              value: JSON.stringify(backup),
            });
            await db.outbox.bulkDelete(conflicts.map((op) => op.id));
          }
          await db.items.clear();
          await db.projects.clear();
          await db.documents.clear();
          await db.replicas.clear();
          await applyOperations(ops, cursor);
          await applyOperations(await db.outbox.toArray(), cursor);
          // Retired tasks cannot be moved. Drop local request metadata as
          // part of the same rebuild that removes their contents.
          await db.settings
            .where("key")
            .startsWith("move:")
            .filter((row) => keys.has("item:" + row.key.slice(5)))
            .delete();
          await db.settings.bulkPut([
            { key: "purgeGeneration", value: String(next) },
            { key: "retired", value: JSON.stringify(retired) },
          ]);
        });
      },
      apply(ops, cursor, epoch) {
        return db.transaction("rw", writeTables, async () => {
          if (epoch !== undefined && (await generation()) !== epoch)
            throw new Error("Otra ventana ha actualizado el espacio.");
          const previous = (await db.settings.get("cursor"))?.value ?? "0";
          if (BigInt(cursor) <= BigInt(previous)) return;
          await applyOperations(ops, cursor);
        });
      },
    },
    subscribe(next, error) {
      const subscription = liveQuery(() =>
        db.transaction(
          "r",
          db.items,
          db.projects,
          db.replicas,
          async (): Promise<TaskSnapshot> => ({
            ...(await readBoardData(db)),
            ...(await readTasks()),
            projects: await readProjects(),
            events: (await readEventGroups()).flatMap(({ events }) => events),
            routines: await readRoutines(),
          }),
        ),
      ).subscribe({ next, error });
      return () => subscription.unsubscribe();
    },
    items: {
      duplicate(id) {
        return db.transaction("rw", writeTables, async () => {
          const original = await getItem(id);
          if (original.projectId) await getProject(original.projectId);
          const copy: Item = {
            ...original,
            id: v7(),
            title: original.title + " (copia)",
            order: await nextOrder(original.status),
          };
          await db.items.add(copy);
          await record(db, "item", copy);
          const document = await db.documents.get(id);
          if (document) {
            // A full Yjs state belongs to the new document from here onwards.
            await writeDocument(copy.id, encodeDocument(document.state));
          }
          return copy.id;
        });
      },
      create(input) {
        const title = requiredText(
          input.title,
          "Escribe un título para la tarea.",
        );
        return db.transaction("rw", writeTables, async () => {
          if (input.projectId) await getProject(input.projectId);
          const id = v7();
          const { columnId, tagIds, ...fields } = input;
          const column = columnId
            ? (await readColumns(db, input.projectId)).find(
                (c) => c.id === columnId && !c.archived,
              )
            : undefined;
          if (columnId && !column)
            throw new Error("La columna ya no está disponible.");
          const status = column?.status ?? "todo";
          const item: Item = {
            ...fields,
            id,
            workspaceId: await workspaceId(),
            title,
            status,
            order: await nextOrder(status),
            tagIds: [...new Set(tagIds)],
            props: column ? newColumnProps(column, input.projectId) : {},
            notes: "",
          };
          await db.items.add(item);
          await record(db, "item", item);
          return id;
        });
      },
      update(id, changes, documentUpdate) {
        return db.transaction("rw", writeTables, async () => {
          const previous = await getItem(id);
          const item = { ...previous };
          if ("projectId" in changes) {
            if (changes.projectId) await getProject(changes.projectId);
            item.projectId = changes.projectId;
          }
          if (changes.title !== undefined) {
            item.title = requiredText(
              changes.title,
              "Escribe un título para la tarea.",
            );
          }
          if (changes.notes !== undefined) item.notes = changes.notes;
          item.tagIds = taskTags(previous, changes.tagIds);
          if ("start" in changes) item.start = changes.start;
          if ("due" in changes) item.due = changes.due;
          if ("allDay" in changes) item.allDay = changes.allDay;
          if ("recurrence" in changes) item.recurrence = changes.recurrence;
          await db.items.put(item);
          await record(db, "item", item, previous);
          for (const field of taskDurationFields) {
            if (!(field in changes)) continue;
            const value = changes[field];
            if (value === taskDuration(previous, field)) continue;
            const op = await recordField(
              db,
              id,
              propertyPrefix + field,
              value ?? null,
            );
            await materialize(db, op, await mergeReplica(db, op));
          }
          if (documentUpdate) {
            await writeDocument(id, encodeDocument(documentUpdate));
          }
        });
      },
      setProperty(id, name, value) {
        const key = requiredText(name, "Escribe un nombre para la propiedad.");
        return db.transaction("rw", writeTables, async () => {
          await getItem(id);
          const op = await recordField(db, id, propertyPrefix + key, value);
          await materialize(db, op, await mergeReplica(db, op));
        });
      },
      move(id, status) {
        return db.transaction("rw", writeTables, async () => {
          const item = await getItem(id);
          if (item.status === status) return;
          const next = { ...item, status, order: await nextOrder(status) };
          await db.items.put(next);
          await record(db, "item", next, item);
        });
      },
      async remove(id) {
        await removeItems([id]);
      },
      removeMany: removeItems,
    },
    projects: {
      remove(id) {
        return db.transaction("rw", writeTables, async () => {
          const project = await getProject(id);
          const items = (await db.items.toArray()).filter(
            (item) => item.projectId === id && !item.deletedAt,
          );
          await removeItems(items.map((item) => item.id));
          for (const { key, state } of await db.replicas.toArray()) {
            if (key.startsWith(routineKeyPrefix)) {
              const routine = readRoutine(key, state);
              if (routine?.projectId === id)
                await setRoutineField(routine.id, "removed", true);
            } else if (key.startsWith(eventKeyPrefix)) {
              const group = readEventGroup(key, state);
              if (group?.events.some((event) => event.projectId === id))
                await setEventField(key.slice("item:".length), "removed", true);
            }
          }
          const removed = { ...project, deletedAt: new Date().toISOString() };
          await db.projects.put(removed);
          await record(db, "project", removed, project);
          return items.map((item) => item.id);
        });
      },
      create(input, color, appearance = {}) {
        const name = requiredText(input, "Escribe un nombre para el proyecto.");
        const cleaned = cleanAppearance(appearance);
        if (color !== undefined && !isProjectColor(color)) {
          throw new Error("Elige un color válido para el proyecto.");
        }
        return db.transaction("rw", writeTables, async () => {
          const last = await db.projects.orderBy("order").last();
          const id = v7();
          const project: Project = {
            id,
            workspaceId: await workspaceId(),
            name,
            ...cleaned,
            ...(color !== undefined ? { color: color.toLowerCase() } : {}),
            order: generateKeyBetween(last?.order ?? null, null),
          };
          await db.projects.add(project);
          await record(db, "project", project);
          return id;
        });
      },
      update(id, changes) {
        return db.transaction("rw", writeTables, async () => {
          const previous = await getProject(id);
          const project = { ...previous, ...cleanAppearance(changes) };
          if (changes.name !== undefined) {
            project.name = requiredText(
              changes.name,
              "Escribe un nombre para el proyecto.",
            );
          }
          if ("color" in changes) {
            if (changes.color !== undefined && !isProjectColor(changes.color)) {
              throw new Error("Elige un color válido para el proyecto.");
            }
            project.color = changes.color?.toLowerCase();
          }
          await db.projects.put(project);
          await record(db, "project", project, previous);
        });
      },
    },
  };
}
