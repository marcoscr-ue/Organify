import "fake-indexeddb/auto";
import { routineProgress } from "@organify/core";
import { expect, it } from "vitest";
import * as Y from "yjs";
import {
  createTaskRepositories,
  parseOrganifyTransfer,
  decodeDocument,
  type OrganifyTransfer,
} from "../src";

const repositories = () =>
  createTaskRepositories("transfer-" + crypto.randomUUID());
const roundTrip = (file: OrganifyTransfer) =>
  parseOrganifyTransfer(JSON.stringify(file));
const complete = { kind: "workspace" } as const;

function withoutIdentities(file: OrganifyTransfer) {
  const projection = <T extends { id: string; projectId?: string }>(
    entry: T,
  ) => ({
    ...entry,
    id: "",
    projectId: file.projects.find(({ id }) => id === entry.projectId)?.name,
  });
  return {
    projects: file.projects.map((project) => ({
      ...project,
      id: "",
      archived: Boolean(project.archived),
    })),
    tasks: file.tasks.map((task) => {
      if (!task.document) return projection(task);
      const note = new Y.Doc();
      Y.applyUpdate(note, decodeDocument(task.document));
      const text = note.getText("test").toString();
      note.destroy();
      return { ...projection(task), document: text };
    }),
    routines: file.routines.map(projection),
    events: file.events.map(projection),
  };
}

it("reconstruye notas, progreso de rutinas y series recortadas en una base nueva y al sincronizar", async () => {
  const source = repositories();
  const sharedSpace = crypto.randomUUID();
  const target = createTaskRepositories(
    "transfer-" + crypto.randomUUID(),
    sharedSpace,
  );
  const replica = createTaskRepositories(
    "transfer-" + crypto.randomUUID(),
    sharedSpace,
  );
  await source.workspace.update({
    description: "Espacio de origen",
    coverImage: "preset:forest",
  });
  await target.workspace.update({ description: "Espacio de destino" });
  const projectId = await source.projects.create("Proyecto", "#123456", {
    description: "Proyecto de prueba",
    coverFrame: { fit: "cover", zoom: 2, x: 10, y: 30 },
  });
  const task = await source.items.create({
    title: "Tarea",
    projectId,
    allDay: true,
  });
  const note = new Y.Doc();
  note.getText("test").insert(0, "Nota con español y emoji 🗓️");
  await source.items.update(
    task,
    {
      due: "2026-12-30",
      notes: "Nota anterior",
      estimatedMinutes: 45,
      recurrence: "FREQ=DAILY",
    },
    Y.encodeStateAsUpdate(note),
  );
  note.destroy();
  await source.items.move(task, "done");
  const routineId = await source.routines.create({
    name: "Rutina",
    projectId,
    frequency: "daily",
    steps: [{ id: "paso", label: "Hacer algo" }],
  });
  const [routine] = (await source.transfer.export("Origen", complete)).routines;
  const now = Date.now();
  const { cycle } = routineProgress(
    {
      ...routine!,
      checks: {},
    },
    now,
  );
  await source.routines.setStep(routineId, cycle.start, "paso", true);
  await source.routines.setPaused(routineId, true);
  await source.routines.update(routineId, {
    schedule: {
      frequency: "weekly",
      steps: [{ id: "nuevo", label: "Otro paso" }],
    },
  });
  const event = await source.events.create({
    title: "Serie",
    projectId,
    notes: "Notas del evento",
    color: "#abcdef",
    reminderMinutes: 30,
    timing: {
      allDay: false,
      start: "2026-10-23T09:00",
      end: "2026-10-23T10:00",
      timeZone: "Europe/Madrid",
    },
    recurrence: { frequency: "daily", interval: 1, until: "2026-11-02" },
  });
  await source.events.cancelOccurrence(event, "2026-10-25T09:00");
  await source.events.updateOccurrence(event, "2026-10-28T09:00", {
    notes: "Excepción puntual",
    reminderMinutes: null,
  });
  const changes = { title: "Nuevo tramo" };
  const cut = "2026-10-27T09:00";
  const preview = await source.events.previewFuture(event, cut, changes);
  await source.events.changeFuture(event, cut, changes, preview.revision);

  const exported = roundTrip(await source.transfer.export("Origen", complete));
  expect(exported.workspace.appearance).toEqual({
    description: "Espacio de origen",
    coverImage: "preset:forest",
  });
  expect(exported.events[0]?.segments).toHaveLength(2);
  expect(
    exported.events[0]?.segments?.[0]?.exceptions?.["2026-10-25T09:00"],
  ).toEqual({ cancelled: true });
  expect(
    exported.events[0]?.segments?.[1]?.exceptions?.["2026-10-28T09:00"],
  ).toEqual({
    notes: "Excepción puntual",
    reminderMinutes: null,
  });
  expect(exported.routines[0]?.checks).toEqual({ [cycle.start]: ["paso"] });
  expect(exported.routines[0]?.pauses).toEqual({ [cycle.end]: true });
  expect(Object.keys(exported.routines[0]!.schedules)).toHaveLength(2);

  await target.transfer.import(exported);
  const operations = await target.sync.pending(1000);
  expect(operations.every(({ v }) => v === 1)).toBe(true);
  const workspaceFields = operations.filter(
    (op) => op.kind === "set" && op.field === "workspaceId",
  );
  expect(workspaceFields).toHaveLength(2);
  expect(workspaceFields).toEqual([
    expect.objectContaining({ entity: "project", value: sharedSpace }),
    expect.objectContaining({ entity: "item", value: sharedSpace }),
  ]);
  await replica.sync.apply([...operations].reverse(), "1");
  for (const store of [target, replica]) {
    const restored = roundTrip(
      await store.transfer.export("Destino", complete),
    );
    expect(restored.workspace.appearance).toEqual({
      description: "Espacio de destino",
    });
    expect(withoutIdentities(restored)).toEqual(withoutIdentities(exported));
    expect(restored.projects[0]?.id).not.toBe(projectId);
    expect(restored.tasks[0]?.id).not.toBe(task);
    expect(restored.tasks[0]?.projectId).toBe(restored.projects[0]?.id);
    expect(restored.events[0]?.id).not.toBe(event);
    expect(restored.routines[0]?.id).not.toBe(routineId);
  }
  await target.transfer.import(exported);
  const repeated = await target.transfer.export("Destino", complete);
  expect(repeated.projects).toHaveLength(2);
  expect(new Set(repeated.tasks.map(({ projectId }) => projectId)).size).toBe(
    2,
  );
});

it("exporta un proyecto con sus elementos y una selección con sus proyectos vinculados", async () => {
  const store = repositories();
  const project = await store.projects.create("Proyecto");
  const first = await store.items.create({
    title: "Elegida",
    projectId: project,
  });
  const second = await store.items.create({
    title: "Otra del proyecto",
    projectId: project,
  });
  const removed = await store.items.create({
    title: "Borrada",
    projectId: project,
  });
  await store.items.remove(removed);
  await store.items.create({ title: "Sin proyecto" });
  await store.projects.create("Proyecto distinto");

  const projectFile = roundTrip(
    await store.transfer.export("Personal", { kind: "project", id: project }),
  );
  expect(projectFile.projects.map(({ id }) => id)).toEqual([project]);
  expect(projectFile.tasks.map(({ id }) => id)).toEqual([first, second]);
  const selection = {
    kind: "selection",
    tasks: [first],
    routines: [],
    events: [],
  } as const;
  const selectionFile = roundTrip(
    await store.transfer.export("Personal", selection),
  );
  expect(selectionFile.projects.map(({ id }) => id)).toEqual([project]);
  expect(selectionFile.tasks.map(({ id }) => id)).toEqual([first]);
  await expect(
    store.transfer.export("Personal", { ...selection, tasks: [removed] }),
  ).rejects.toThrow("ya no está disponible");
});

it("rechaza datos incompatibles antes de escribir y revierte una importación fallida", async () => {
  const store = repositories();
  const existing = await store.items.create({ title: "Tarea existente" });
  const exported = roundTrip(await store.transfer.export("Personal", complete));
  const [task] = exported.tasks;
  const pending = await store.sync.pending(1000);

  expect(() =>
    parseOrganifyTransfer(JSON.stringify({ ...exported, formatVersion: 2 })),
  ).toThrow("no reconoce el formato");
  expect(() =>
    roundTrip({ ...exported, tasks: [{ ...task!, projectId: "ausente" }] }),
  ).toThrow("proyecto que falta");
  expect(() =>
    roundTrip({ ...exported, tasks: [{ ...task!, document: "bm90ZXM=" }] }),
  ).toThrow("nota en bloques inválida");
  expect(() => roundTrip({ ...exported, tasks: [task!, task!] })).toThrow(
    "repetido",
  );

  await expect(
    store.transfer.import({
      ...exported,
      tasks: [task!, { ...task!, projectId: "ausente" }],
    }),
  ).rejects.toThrow("proyecto que falta");
  expect(await store.sync.pending(1000)).toEqual(pending);
  expect(
    (await store.transfer.export("Personal", complete)).tasks.map(
      ({ id }) => id,
    ),
  ).toEqual([existing]);
});

it("exporta y traslada solo el contenido visible de la descripción y conserva su formato", async () => {
  const source = repositories();
  const task = await source.items.create({ title: "Texto" });
  const note = new Y.Doc();
  const updates: Uint8Array[] = [];
  note.on("update", (update) => updates.push(update));
  const block = new Y.XmlElement("heading");
  note.getXmlFragment("default").insert(0, [block]);
  block.setAttribute("level", "2");
  const text = new Y.XmlText();
  block.insert(0, [text]);
  text.insert(0, "Visible", { bold: true });
  text.insert(7, "ELIMINADO");
  text.delete(7, 9);
  for (const update of updates) await source.documents.append(task, update);
  await source.sync.acknowledge(
    (await source.sync.pending(100)).map((op) => op.id),
  );
  const file = await source.transfer.export("Origen", complete);
  const request = await source.transfer.requestMove(task, "equipo");
  const prepared = await source.transfer.prepareMove(request);
  for (const value of [file.tasks[0].document, prepared!.data.document]) {
    const bytes = decodeDocument(value!);
    expect(new TextDecoder().decode(bytes)).not.toContain("ELIMINADO");
    const copy = new Y.Doc();
    Y.applyUpdate(copy, bytes);
    expect(copy.getXmlFragment("default").toString()).toBe(
      note.getXmlFragment("default").toString(),
    );
    expect(copy.getXmlFragment("default").toString()).toContain("Visible");
    copy.destroy();
  }
  note.destroy();
});
