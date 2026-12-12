import {
  cleanAppearance,
  isEventOccurrenceStart,
  isEventReminder,
  isEventSchedule,
  isProjectColor,
  isRoutineDate,
  isRoutineSchedule,
  routineDate,
  statuses,
  type Appearance,
  type BoardData,
  type EventException,
  type EventInput,
  type Item,
  type Project,
  type Routine,
} from "@organify/core";
import * as Y from "yjs";
import { validColumn, validTag } from "./board-journal";

export type ExportSelection =
  | { kind: "workspace" }
  | { kind: "project"; id: string }
  | {
      kind: "selection";
      tasks: readonly string[];
      routines: readonly string[];
      events: readonly string[];
    };

export type TransferProject = Omit<
  Project,
  "workspaceId" | "order" | "deletedAt"
>;
export type TransferTask = Omit<Item, "workspaceId" | "order" | "deletedAt"> & {
  document?: string;
};
export type TransferRoutine = Omit<Routine, "checks"> & {
  checks: Record<string, string[]>;
};
type TransferEventData = Omit<EventInput, "projectId"> & {
  exceptions?: Record<string, EventException>;
};
export type TransferEventSegment = TransferEventData & {
  from: string | null;
  before: string | null;
  duration?: number;
};
export type TransferEvent = TransferEventData & {
  id: string;
  projectId?: string;
  segments?: TransferEventSegment[];
};

export interface OrganifyTransfer {
  format: "organify";
  formatVersion: 1;
  boardData?: BoardData;
  workspace: { name: string; appearance?: Appearance };
  projects: TransferProject[];
  tasks: TransferTask[];
  routines: TransferRoutine[];
  events: TransferEvent[];
}

export function encodeDocument(state: Uint8Array) {
  return btoa(Array.from(state, (byte) => String.fromCharCode(byte)).join(""));
}

export function decodeDocument(encoded: string) {
  return Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0));
}

function check(condition: unknown, detail: string): asserts condition {
  if (!condition) throw new Error(`El archivo contiene ${detail}.`);
}

function object(value: unknown, detail: string): Record<string, unknown> {
  check(value && typeof value === "object" && !Array.isArray(value), detail);
  return value as Record<string, unknown>;
}

function hasText(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function array(value: unknown, detail: string): unknown[] {
  check(Array.isArray(value), detail);
  return value;
}

function collection(
  value: unknown,
  detail: string,
): Array<Record<string, unknown> & { id: string }> {
  const ids = new Set<string>();
  return array(value, detail).map((entry) => {
    const record = object(entry, detail);
    check(
      hasText(record.id) && !ids.has(record.id),
      "un identificador inválido o repetido",
    );
    ids.add(record.id);
    return { ...record, id: record.id };
  });
}

function checkAppearance(value: Record<string, unknown>) {
  const { description, coverImage, coverFrame } = value;
  cleanAppearance({
    ...(description !== undefined && { description }),
    ...(coverImage !== undefined && { coverImage }),
    ...(coverFrame !== undefined && { coverFrame }),
  } as Appearance);
}

function optionalText(value: unknown) {
  return value === undefined || typeof value === "string";
}

function optionalDate(value: unknown) {
  return (
    value === undefined ||
    (typeof value === "string" && Number.isFinite(Date.parse(value)))
  );
}

function checkDocument(value: unknown) {
  if (value === undefined) return;
  check(hasText(value), "una nota en bloques inválida");
  const document = new Y.Doc();
  try {
    Y.applyUpdate(document, decodeDocument(value));
  } catch {
    throw new Error("El archivo contiene una nota en bloques inválida.");
  } finally {
    document.destroy();
  }
}

function checkRoutine(routine: Record<string, unknown>) {
  const { name, timeZone, startsOn } = routine;
  const invalid = "una rutina inválida";
  check(
    hasText(name) &&
      hasText(timeZone) &&
      hasText(startsOn) &&
      isRoutineDate(startsOn),
    invalid,
  );
  try {
    routineDate(0, timeZone);
  } catch {
    throw new Error("El archivo contiene una zona horaria de rutina inválida.");
  }
  const schedules = object(routine.schedules, invalid);
  const pauses = object(routine.pauses, invalid);
  const checks = object(routine.checks, invalid);
  const validDate = (date: string) => isRoutineDate(date) && date >= startsOn;
  const validStep = (step: unknown) => hasText(step) && !step.includes(":");
  check(
    Object.hasOwn(schedules, startsOn) &&
      Object.entries(schedules).every(
        ([date, schedule]) =>
          validDate(date) &&
          isRoutineSchedule(schedule) &&
          schedule.steps.every(({ id }) => validStep(id)),
      ) &&
      Object.entries(pauses).every(
        ([date, paused]) => validDate(date) && typeof paused === "boolean",
      ) &&
      Object.entries(checks).every(
        ([date, steps]) =>
          validDate(date) && Array.isArray(steps) && steps.every(validStep),
      ),
    invalid,
  );
}

function isBoundary(value: unknown): value is string | null {
  return (
    value === null ||
    (typeof value === "string" &&
      /^\d{4}-\d{2}-\d{2}(T(?:[01]\d|2[0-3]):[0-5]\d)?$/.test(value) &&
      isRoutineDate(value.slice(0, 10)))
  );
}

function checkEventData(
  event: Record<string, unknown>,
  id: string,
  segment = false,
) {
  const invalid = "un evento o tramo inválido";
  const { title, notes, color, reminderMinutes, from, before, duration } =
    event;
  check(
    hasText(title) &&
      typeof notes === "string" &&
      (color === null || isProjectColor(color)) &&
      (reminderMinutes === undefined || isEventReminder(reminderMinutes)) &&
      isEventSchedule(event),
    invalid,
  );
  if (segment) {
    check(
      isBoundary(from) &&
        isBoundary(before) &&
        (duration === undefined ||
          (typeof duration === "number" &&
            Number.isSafeInteger(duration) &&
            duration > 0)),
      invalid,
    );
  }
  if (event.exceptions === undefined) return;
  const calendarEvent = {
    id,
    groupId: id,
    title,
    notes,
    color,
    timing: event.timing,
    recurrence: event.recurrence,
    ...(segment && {
      from: from as string | null,
      before: before as string | null,
    }),
  };
  for (const [start, value] of Object.entries(
    object(event.exceptions, invalid),
  )) {
    const { title, notes, color, timing, cancelled, reminderMinutes } = object(
      value,
      invalid,
    );
    check(
      isEventOccurrenceStart(calendarEvent, start) &&
        (title === undefined || hasText(title)) &&
        optionalText(notes) &&
        (color === undefined || color === null || isProjectColor(color)) &&
        (timing === undefined ||
          isEventSchedule({ timing, recurrence: null })) &&
        (cancelled === undefined || cancelled === true) &&
        (reminderMinutes === undefined || isEventReminder(reminderMinutes)),
      "una excepción de evento inválida",
    );
  }
}

export function parseOrganifyTransfer(text: string): OrganifyTransfer {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error("El archivo no contiene un JSON válido.");
  }
  const file = object(value, "un formato desconocido");
  if (file.format !== "organify")
    throw new Error("El archivo no es una exportación de Organify.");
  if (file.formatVersion !== 1)
    throw new Error(
      "Esta versión de Organify no reconoce el formato del archivo.",
    );

  const workspace = object(file.workspace, "un espacio de origen inválido");
  check(hasText(workspace.name), "un espacio de origen sin nombre");
  if (workspace.appearance !== undefined)
    checkAppearance(object(workspace.appearance, "una apariencia inválida"));

  const projects = collection(file.projects, "una lista de proyectos inválida");
  const projectIds = new Set<unknown>(projects.map(({ id }) => id));
  function checkProjectId({ projectId }: Record<string, unknown>) {
    check(
      projectId === undefined || projectIds.has(projectId),
      "un vínculo a un proyecto que falta",
    );
  }
  if (file.boardData !== undefined) {
    const data = object(file.boardData, "un tablero inválido");
    for (const tag of collection(data.tags, "etiquetas inválidas"))
      check(validTag(tag), "una etiqueta inválida");
    for (const entry of array(data.boards, "tableros inválidos")) {
      const board = object(entry, "un tablero inválido");
      checkProjectId(board);
      for (const column of collection(board.columns, "columnas inválidas"))
        check(validColumn(column), "una columna inválida");
    }
  }
  for (const project of projects) {
    check(
      hasText(project.name) &&
        (project.color === undefined || isProjectColor(project.color)) &&
        (project.archived === undefined ||
          typeof project.archived === "boolean"),
      "un proyecto inválido",
    );
    checkAppearance(project);
  }
  for (const task of collection(file.tasks, "una lista de tareas inválida")) {
    checkProjectId(task);
    check(
      hasText(task.title) &&
        statuses.some((status) => status === task.status) &&
        typeof task.notes === "string" &&
        optionalText(task.recurrence) &&
        optionalDate(task.start) &&
        optionalDate(task.due) &&
        (task.allDay === undefined || typeof task.allDay === "boolean") &&
        Array.isArray(task.tagIds) &&
        task.tagIds.every(hasText),
      "una tarea inválida",
    );
    object(task.props, "propiedades de tarea inválidas");
    checkDocument(task.document);
  }
  for (const routine of collection(
    file.routines,
    "una lista de rutinas inválida",
  )) {
    checkProjectId(routine);
    checkRoutine(routine);
  }
  for (const event of collection(
    file.events,
    "una lista de eventos inválida",
  )) {
    checkProjectId(event);
    checkEventData(event, event.id);
    if (event.segments !== undefined) {
      const segments = array(event.segments, "una lista de tramos inválida");
      check(
        event.recurrence && segments.length && event.exceptions === undefined,
        "una serie inválida",
      );
      for (const segment of segments)
        checkEventData(object(segment, "un tramo inválido"), event.id, true);
    }
  }
  return value as OrganifyTransfer;
}
