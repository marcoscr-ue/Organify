import "fake-indexeddb/auto";
import Dexie from "dexie";
import { expect, it } from "vitest";
import * as Y from "yjs";
import {
  createTaskRepositories,
  type TaskRepositories,
  type TaskSnapshot,
} from "../src/index";

const repo = () => createTaskRepositories("test-" + crypto.randomUUID());
function snapshot(store: TaskRepositories): Promise<TaskSnapshot> {
  return new Promise((resolve, reject) => {
    const stop = store.subscribe((value) => {
      stop();
      resolve(value);
    }, reject);
  });
}
function document(
  store: TaskRepositories,
  id: string,
): Promise<Uint8Array | undefined> {
  return new Promise((resolve, reject) => {
    const stop = store.documents.subscribe(
      id,
      (value) => {
        stop();
        resolve(value);
      },
      reject,
    );
  });
}

it("mueve una tarea entre bases y replica el alta, las notas, las etiquetas y el borrado con protocolo 1", async () => {
  const source = repo();
  const target = createTaskRepositories(
    "test-" + crypto.randomUUID(),
    "equipo",
  );
  const projectId = await source.projects.create("Privado");
  const destination = await target.projects.create("Trabajo");
  const tag = { name: "Urgente", color: "#456789" };
  const tagId = await source.board.saveTag(tag);
  await source.board.saveTag({ ...tag, name: "Otra" });
  const existing = await target.board.saveTag(tag);
  const id = await source.items.create({
    title: "Llamar",
    projectId,
    tagIds: [tagId],
    start: "2026-12-17T08:00:00Z",
  });
  const note = new Y.Doc();
  note.getText().insert(0, "Notas");
  await source.items.update(
    id,
    { estimatedMinutes: 45, recurrence: "FREQ=WEEKLY" },
    Y.encodeStateAsUpdate(note),
  );
  await source.items.setProperty(id, "boardColumn", "local");
  await source.items.move(id, "doing");
  const peer = repo();
  const before = await source.sync.pending(100);
  await peer.sync.apply(before, "1");
  await source.sync.acknowledge(before.map((op) => op.id));
  const next = await source.transfer.moveTask(id, target.transfer, destination);
  expect(next).not.toBe(id);
  expect((await snapshot(source)).items).toEqual([]);
  const deletion = await source.sync.pending(10);
  expect(deletion).toMatchObject([{ v: 1, kind: "delete", entityId: id }]);
  await peer.sync.apply(deletion, "2");
  expect((await snapshot(peer)).items).toEqual([]);
  const other = repo();
  await other.sync.apply(await target.sync.pending(100), "1");
  for (const store of [target, other]) {
    const data = await snapshot(store);
    expect(data.projects).toHaveLength(1);
    expect(data.tags).toEqual([{ ...tag, id: existing }]);
    expect(data.items).toMatchObject([
      {
        id: next,
        workspaceId: "equipo",
        title: "Llamar",
        status: "doing",
        tagIds: [existing],
        projectId: destination,
        start: "2026-12-17T08:00:00Z",
        recurrence: "FREQ=WEEKLY",
      },
    ]);
    expect(data.items[0].props).toEqual({ estimatedMinutes: 45 });
    const copy = new Y.Doc();
    Y.applyUpdate(copy, (await document(store, next))!);
    expect(copy.getText().toString()).toBe("Notas");
  }
});

it("no borra el origen si falla el destino o se edita durante el traslado", async () => {
  const source = repo(),
    target = repo();
  const id = await source.items.create({ title: "Antes" });
  await expect(source.transfer.moveTask(id, source.transfer)).rejects.toThrow(
    "otro espacio",
  );
  await expect(
    source.transfer.moveTask(id, target.transfer, "inexistente"),
  ).rejects.toThrow("proyecto");
  expect(await target.sync.pendingCount()).toBe(0);
  const receive = target.transfer.receiveTask;
  target.transfer.receiveTask = async (data) => {
    await source.items.update(id, { title: "Después" });
    return receive(data);
  };
  await expect(source.transfer.moveTask(id, target.transfer)).rejects.toThrow(
    "Revisa ambos",
  );
  expect((await snapshot(source)).items[0].title).toBe("Después");
  expect((await snapshot(target)).items[0].title).toBe("Antes");
});

it("reconoce al propietario guardado por versiones anteriores y conserva su cola y cursor", async () => {
  const name = "test-" + crypto.randomUUID();
  const previous = createTaskRepositories(name);
  const id = await previous.items.create({ title: "Cambio pendiente" });
  await previous.sync.apply([], "42");
  const pending = await previous.sync.pending(100);
  const oldDatabase = await new Dexie(name).open();
  await oldDatabase.table("settings").put({ key: "account", value: "primera" });
  oldDatabase.close();

  const project = "https://example.supabase.co";
  const original = createTaskRepositories(name);
  const other = repo();
  await expect(original.sync.tryBind("segunda", project)).resolves.toBe(false);
  await expect(other.sync.tryBind("segunda", project)).resolves.toBe(true);
  await expect(original.sync.tryBind("primera", project)).resolves.toBe(true);
  await expect(
    original.sync.tryBind("primera", "https://other.supabase.co"),
  ).resolves.toBe(false);
  await expect(original.sync.account()).resolves.toEqual({
    userId: "primera",
    projectUrl: project,
  });
  expect((await snapshot(original)).items.map((item) => item.id)).toEqual([id]);
  expect(await original.sync.pending(100)).toEqual(pending);
  expect(await original.sync.pendingCount()).toBe(pending.length);
  expect(await original.sync.cursor()).toBe("42");
  expect((await snapshot(other)).items).toEqual([]);
  expect(await other.sync.pending(100)).toEqual([]);
  expect(await other.sync.pendingCount()).toBe(0);
  expect(await other.sync.cursor()).toBe("0");
});

it("vincula una base sin cuenta a un solo propietario ante conexiones concurrentes", async () => {
  const name = "test-" + crypto.randomUUID();
  const project = "https://example.supabase.co";
  const first = createTaskRepositories(name);
  const second = createTaskRepositories(name);
  await first.sync.cursor();
  const [a, b] = await Promise.all([
    first.sync.tryBind("primera", project),
    second.sync.tryBind("segunda", project),
  ]);
  expect([a, b].filter(Boolean)).toHaveLength(1);
  expect((await first.sync.account())?.userId).toBe(a ? "primera" : "segunda");
});

it("borra un proyecto, sus tareas, rutinas y todos los tramos de eventos, y replica el borrado con protocolo 1", async () => {
  const source = repo();
  const target = repo();
  const projectId = await source.projects.create("Proyecto");
  const other = await source.projects.create("Otro proyecto");
  const task = await source.items.create({ title: "Borrar", projectId });
  const keep = await source.items.create({
    title: "Conservar",
    projectId: other,
  });
  await source.routines.create({
    name: "Rutina",
    projectId,
    frequency: "daily",
    steps: [{ id: "s", label: "Paso" }],
  });
  const event = await source.events.create({
    title: "Serie",
    projectId,
    notes: "",
    color: null,
    timing: { allDay: true, start: "2026-12-02", end: "2026-12-03" },
    recurrence: { frequency: "daily", interval: 1, until: null },
  });
  const changes = { title: "Nuevo tramo" };
  const preview = await source.events.previewFuture(
    event,
    "2026-12-04",
    changes,
  );
  await source.events.changeFuture(
    event,
    "2026-12-04",
    changes,
    preview.revision,
  );
  const before = await snapshot(source);
  expect(before.events.length).toBeGreaterThan(1);
  const previous = await source.sync.pending(1000);
  await target.sync.apply(previous, "1");
  await source.sync.acknowledge(previous.map(({ id }) => id));
  expect(await source.projects.remove(projectId)).toEqual([task]);
  const removals = await source.sync.pending(1000);
  expect(removals.every((op) => op.v === 1)).toBe(true);
  expect(removals.filter((op) => op.kind === "delete")).toHaveLength(2);
  await target.sync.apply([...removals].reverse(), "2");
  await target.sync.apply(removals, "3");
  for (const store of [source, target]) {
    const result = await snapshot(store);
    expect(result.projects.map(({ id }) => id)).toEqual([other]);
    expect(result.items.map(({ id }) => id)).toEqual([keep]);
    expect(result.routines).toEqual([]);
    expect(result.events).toEqual([]);
  }
});

it("duplica tareas con propiedades y notas independientes que otro cliente puede reconstruir", async () => {
  const source = repo();
  const projectId = await source.projects.create("Proyecto");
  const id = await source.items.create({
    title: "Original",
    projectId,
    start: "2026-12-02T10:00:00Z",
  });
  const note = new Y.Doc();
  note.getText("test").insert(0, "Descripción");
  await source.items.update(
    id,
    { notes: "Nota anterior", recurrence: "FREQ=DAILY", estimatedMinutes: 45 },
    Y.encodeStateAsUpdate(note),
  );
  await source.items.move(id, "doing");
  const copy = await source.items.duplicate(id);
  const target = repo();
  await target.sync.apply(await source.sync.pending(1000), "1");
  const result = await snapshot(target);
  const original = result.items.find((item) => item.id === id)!;
  const duplicated = result.items.find((item) => item.id === copy)!;
  expect(copy).not.toBe(id);
  expect(duplicated).toMatchObject({
    title: "Original (copia)",
    projectId,
    status: "doing",
    notes: "Nota anterior",
    recurrence: "FREQ=DAILY",
    props: { estimatedMinutes: 45 },
  });
  expect(duplicated.order).not.toBe(original.order);
  const copiedDoc = new Y.Doc();
  Y.applyUpdate(copiedDoc, (await document(target, copy))!);
  expect(copiedDoc.getText("test").toString()).toBe("Descripción");
  copiedDoc.getText("test").insert(0, "Copia ");
  await target.documents.append(copy, Y.encodeStateAsUpdate(copiedDoc));
  const originalDoc = new Y.Doc();
  Y.applyUpdate(originalDoc, (await document(target, id))!);
  expect(originalDoc.getText("test").toString()).toBe("Descripción");
  note.destroy();
  copiedDoc.destroy();
  originalDoc.destroy();
});

it("revierte campos y operaciones si falla el guardado de las notas dentro de la misma transacción", async () => {
  const store = repo();
  const id = await store.items.create({ title: "Original" });
  const note = new Y.Doc();
  note.getText("text").insert(0, "Nota guardada");
  await store.documents.append(id, Y.encodeStateAsUpdate(note));
  note.destroy();
  const before = await store.sync.pending(1000);
  await expect(
    store.items.update(id, { title: "No guardar" }, new Uint8Array([255])),
  ).rejects.toBeDefined();
  expect((await snapshot(store)).items[0].title).toBe("Original");
  expect(await store.sync.pending(1000)).toEqual(before);
});
