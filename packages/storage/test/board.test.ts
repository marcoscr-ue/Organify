import "fake-indexeddb/auto";
import { expect, it } from "vitest";
import { boardColumns, taskColumn, parseOp, type Op } from "@organify/core";
import {
  createTaskRepositories,
  parseOrganifyTransfer,
  type TaskRepositories,
  type TaskSnapshot,
} from "../src";

const repo = () => createTaskRepositories("test-" + crypto.randomUUID());
function snapshot(store: TaskRepositories): Promise<TaskSnapshot> {
  return new Promise((resolve, reject) => {
    const stop = store.subscribe((value) => {
      stop();
      resolve(value);
    }, reject);
  });
}
async function drain(store: TaskRepositories) {
  const ops = await store.sync.pending(1000);
  await store.sync.acknowledge(ops.map((op) => op.id));
  return ops;
}
const fields = (ops: Op[]) =>
  ops.map((op) => (op.kind === "set" ? op.field : "delete")).sort();
const review = {
  name: "Revisión",
  status: "doing",
  color: "#347198",
  icon: "clock",
  limit: 2,
} as const;
const design = { name: "Diseño", color: "#347198" };
it("omite valores iniciales vacíos y conserva los borrados explícitos", async () => {
  const source = repo(),
    target = repo();
  const id = await source.items.create({
    title: "Página",
    projectId: undefined,
  });
  const ops = await drain(source);
  expect(fields(ops)).toEqual(["order", "status", "title", "workspaceId"]);
  await target.sync.apply(ops.reverse(), "1");
  expect((await snapshot(target)).items[0]).toMatchObject({
    id,
    tagIds: [],
    props: {},
    notes: "",
    status: "todo",
  });
  const tag = await source.board.saveTag(design);
  expect(await drain(source)).toHaveLength(1);
  await source.items.update(id, { tagIds: [tag, tag], notes: "Idea" });
  const changes = await drain(source);
  expect(fields(changes)).toEqual(["notes", "tagIds"]);
  await source.items.update(id, { tagIds: [tag] });
  await source.board.saveTag({ ...design, id: tag });
  expect(await drain(source)).toHaveLength(0);
  await source.items.update(id, { tagIds: [], notes: "" });
  const clear = await drain(source);
  expect(fields(clear)).toEqual(["notes", "tagIds"]);
  await target.sync.apply([...clear, ...changes], "2");
  expect((await snapshot(target)).items[0]).toMatchObject({
    tagIds: [],
    notes: "",
  });
});
it("sincroniza columnas y etiquetas con operaciones de protocolo 1 y tolera clientes anteriores", async () => {
  const left = repo(),
    right = repo();
  const projectId = await left.projects.create("Web");
  const tag = await left.board.saveTag(design);
  const columnId = await left.board.saveColumn(projectId, review, 2);
  const id = await left.items.create({
    title: "Texto",
    projectId,
    columnId,
    tagIds: [tag],
  });
  const all = await drain(left);
  expect(all.every((op) => parseOp(op).v === 1)).toBe(true);
  await right.sync.apply(
    all.filter((op) => !op.entityId.startsWith("board/")).reverse(),
    "1",
  );
  const old = await snapshot(right);
  expect(old.items).toHaveLength(1);
  expect(
    taskColumn(old.items[0], boardColumns(old, projectId), projectId),
  ).toBe("doing");
  await right.sync.apply(all.reverse(), "2");
  const restored = await snapshot(right);
  expect(restored.tags).toEqual([{ id: tag, ...design }]);
  expect(boardColumns(restored, projectId).map((c) => c.id)).toEqual([
    "todo",
    "doing",
    columnId,
    "done",
  ]);
  expect(
    taskColumn(restored.items[0], boardColumns(restored, projectId), projectId),
  ).toBe(columnId);
  expect(taskColumn(restored.items[0], boardColumns(restored))).toBe("doing");
  await right.items.move(id, "done");
  await left.sync.apply(await drain(right), "1");
  const after = await snapshot(left);
  expect(
    taskColumn(after.items[0], boardColumns(after, projectId), projectId),
  ).toBe("done");
});
it("reordena solo la tarjeta movida y no retransmite una columna intacta", async () => {
  const db = repo();
  const first = await db.items.create({ title: "Primera" });
  const last = await db.items.create({ title: "Segunda" });
  const col = await db.board.saveColumn(undefined, review, 2);
  await drain(db);
  await db.board.saveColumn(undefined, { ...review, id: col }, 2);
  await db.board.place(first, undefined, "todo");
  expect(await drain(db)).toHaveLength(0);
  await db.board.place(last, undefined, "todo", { id: first, after: false });
  expect(fields(await drain(db))).toEqual(["order"]);
  expect((await snapshot(db)).items.map((item) => item.id)).toEqual([
    last,
    first,
  ]);
  await db.board.place(last, undefined, "doing");
  expect(fields(await drain(db))).toEqual(["status"]);
  await db.board.place(last, undefined, col);
  expect(fields(await drain(db))).toEqual(["prop:boardColumn"]);
  await db.board.saveColumn(
    undefined,
    { ...review, id: col, name: "Validación" },
    0,
  );
  expect(await drain(db)).toHaveLength(1);
  expect(boardColumns(await snapshot(db))[0].id).toBe(col);
});
it("archivar, restaurar y eliminar con destino natural cuestan una operación sin perder tareas", async () => {
  const db = repo();
  const columnId = await db.board.saveColumn(undefined, review, 1);
  for (const title of ["A", "B", "C"])
    await db.items.create({ title, columnId });
  await drain(db);
  const assigned = async () => {
    const data = await snapshot(db);
    return data.items.map((item) => taskColumn(item, boardColumns(data)));
  };
  await db.board.saveColumn(
    undefined,
    { ...review, id: columnId, archived: true },
    1,
  );
  expect(await assigned()).toEqual(Array(3).fill("doing"));
  expect(await drain(db)).toHaveLength(1);
  await db.board.saveColumn(undefined, { ...review, id: columnId }, 1);
  expect(await assigned()).toEqual(Array(3).fill(columnId));
  expect(await drain(db)).toHaveLength(1);
  await db.board.removeColumn(undefined, columnId, "doing");
  expect(await drain(db)).toHaveLength(1);
  expect(await assigned()).toEqual(Array(3).fill("doing"));
  await expect(db.board.removeColumn(undefined, "todo")).rejects.toThrow();
});
it("el cambio de estado y el traslado explícito actualizan todas las tareas de la columna", async () => {
  const db = repo();
  const columnId = await db.board.saveColumn(undefined, review, 2);
  await db.items.create({ title: "A", columnId });
  await db.items.create({ title: "B" });
  await db.board.saveColumn(
    undefined,
    { ...review, id: columnId, status: "todo" },
    2,
  );
  expect((await snapshot(db)).items.every((t) => t.status === "todo")).toBe(
    true,
  );
  await db.board.removeColumn(undefined, columnId, "done");
  const data = await snapshot(db);
  expect(data.items.find((t) => t.title === "A")?.status).toBe("done");
  expect(data.items.find((t) => t.title === "B")?.status).toBe("todo");
});
it("conserva altas concurrentes y permite insertar entre claves de orden iguales", async () => {
  const left = repo(),
    right = repo();
  const a = await left.board.saveColumn(undefined, review, 2);
  const b = await right.board.saveColumn(
    undefined,
    { ...review, name: "Esperando" },
    2,
  );
  await left.board.saveTag(design);
  await right.board.saveTag({ ...design, name: "Móvil" });
  const aOps = await drain(left),
    bOps = await drain(right);
  await left.sync.apply(bOps, "1");
  await right.sync.apply(aOps.reverse(), "1");
  const merged = await snapshot(left);
  expect(merged.tags).toEqual((await snapshot(right)).tags);
  expect(merged.tags).toHaveLength(2);
  expect(boardColumns(merged)).toEqual(boardColumns(await snapshot(right)));
  const middle = await left.board.saveColumn(
    undefined,
    { ...review, name: "Pruebas" },
    3,
  );
  await right.sync.apply((await drain(left)).reverse(), "2");
  const ids = boardColumns(await snapshot(right)).map((c) => c.id);
  expect(ids[3]).toBe(middle);
  expect(new Set([ids[2], ids[4]])).toEqual(new Set([a, b]));
});
it("mantiene independientes las columnas de espacio y de proyecto y guarda cambios atómicos", async () => {
  const db = repo();
  const projectId = await db.projects.create("Proyecto");
  const project = await db.board.saveColumn(projectId, review, 2);
  const global = await db.board.saveColumn(undefined, review, 2);
  const tag = await db.board.saveTag(design);
  const id = await db.items.create({
    title: "A",
    projectId,
    columnId: project,
  });
  await drain(db);
  await expect(
    db.board.place(id, projectId, global, undefined, [tag]),
  ).rejects.toThrow();
  expect(await drain(db)).toHaveLength(0);
  await db.board.place(id, undefined, global, undefined, [tag]);
  expect(fields(await drain(db))).toEqual(["prop:boardColumn", "tagIds"]);
  const data = await snapshot(db);
  expect(
    taskColumn(data.items[0], boardColumns(data, projectId), projectId),
  ).toBe(project);
  expect(taskColumn(data.items[0], boardColumns(data))).toBe(global);
  await db.board.removeTag(tag);
  expect(await drain(db)).toHaveLength(1);
  expect((await snapshot(db)).tags).toEqual([]);
});
it("reutiliza una etiqueta local por nombre y agrupa duplicados incluidos en un archivo", async () => {
  const source = repo(),
    target = repo();
  const tag = await source.board.saveTag(design);
  const local = { name: "DISEÑO", color: "#117766" };
  const existing = await target.board.saveTag(local);
  await source.items.create({ title: "A", tagIds: [tag] });
  const file = await source.transfer.export("Personal", { kind: "workspace" });
  file.boardData!.tags.push({ ...design, id: "second", color: "#ffff00" });
  file.tasks[0].tagIds.push("second");
  await target.transfer.import(file);
  const data = await snapshot(target);
  expect(data.tags).toEqual([{ ...local, id: existing }]);
  expect(data.items[0].tagIds).toEqual([existing]);
  await expect(
    target.board.saveTag({ ...local, id: existing, color: "#123456" }),
  ).resolves.toBe(existing);
  const clean = repo();
  await clean.transfer.import(file);
  expect((await snapshot(clean)).tags).toHaveLength(1);
});

it("exporta e importa las definiciones necesarias con identificadores de destino", async () => {
  const source = repo(),
    dest = repo();
  const projectId = await source.projects.create("Web");
  const columnId = await source.board.saveColumn(projectId, review, 2);
  const tag = await source.board.saveTag(design);
  await source.board.saveTag({ ...design, name: "Privada" });
  await source.items.create({ title: "A", columnId, projectId, tagIds: [tag] });
  const file = await source.transfer.export("Personal", {
    kind: "project",
    id: projectId,
  });
  expect(file.boardData?.tags).toHaveLength(1);
  await dest.transfer.import(parseOrganifyTransfer(JSON.stringify(file)));
  const data = await snapshot(dest);
  const item = data.items[0];
  const col = boardColumns(data, item.projectId)[2];
  expect(col.id).not.toBe(columnId);
  expect(col.name).toBe(review.name);
  expect(
    taskColumn(item, boardColumns(data, item.projectId), item.projectId),
  ).toBe(col.id);
  expect(item.tagIds).toEqual([data.tags[0].id]);
  expect(item.tagIds[0]).not.toBe(tag);
});
