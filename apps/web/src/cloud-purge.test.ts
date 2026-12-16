import { expect, it } from "vitest";
import { createWorkspaceSecret, createOpCodec } from "@organify/crypto";
import type { Op } from "@organify/core";
import { projectPurge, type DevicePanel } from "./cloud-purge";
import { moveRevision } from "@organify/storage";
import { mergeOp } from "@organify/core";

const info: DevicePanel = {
  compatible: true,
  enabled: true,
  ready: true,
  through: "100",
  days: 7,
  generation: 2,
  devices: [],
};
function change(
  n: number,
  id: string,
  field?: string,
  value: string | boolean = "private",
): Op {
  const base = {
    v: 1 as const,
    id: crypto.randomUUID(),
    deviceId: "pc",
    hlc: n + ":0",
    entity: id === "p" ? ("project" as const) : ("item" as const),
    entityId: id,
  };
  return field
    ? { ...base, kind: "set", field, value }
    : { ...base, kind: "delete" };
}
const deleted = [
  change(1, "p", "name", "privado"),
  change(2, "t", "projectId", "p"),
  change(3, "t", "doc:note"),
  change(4, "routine/r", "routine:projectId", "p"),
  change(5, "event/e", "event:projectId", "p"),
  change(6, "board/p", "b:1"),
  change(7, "routine/r", "routine:removed", true),
  change(8, "event/e", "event:removed", true),
  change(9, "t"),
  change(10, "p"),
];
const rows = (ops: Op[]) =>
  ops.map((op, i) => ({ op, cursor: String(i + 1), bytes: 500 }));

it("purga juntos proyecto, tablero, tarea, notas, rutina y eventos sin revelar identificadores en el comprobante", async () => {
  const codec = createOpCodec("account", await createWorkspaceSecret());
  const plan = await projectPurge(
    rows([
      ...deleted,
      change(11, "other", "projectId", "p"),
      change(12, "other", "projectId", "different"),
    ]),
    info,
    codec,
  );
  expect(plan?.names).toEqual(["privado"]);
  expect(plan?.bytes).toBe(5000);
  expect(plan?.request.discard.sort()).toEqual(
    deleted.map((_, i) => String(i + 1)).sort(),
  );
  expect(JSON.stringify(plan?.request)).not.toContain("privado");
  const receipt = await codec.open(plan!.request.receipt);
  expect(receipt).toMatchObject({
    kind: "set",
    field: "purge:3",
    value: expect.arrayContaining([
      "project:p",
      "item:t",
      "item:board/p",
      "item:event/e",
      "item:routine/r",
    ]),
  });
});
it("no purga una tarea trasladada si llegó una edición de un dispositivo con el reloj atrasado", async () => {
  const codec = createOpCodec("account", await createWorkspaceSecret());
  const project = change(1, "t", "projectId", "p");
  const deletion = {
    ...change(4, "t"),
    moveRevision: moveRevision(mergeOp({ fields: {} }, project)),
  };
  const ops = [project, deletion, change(5, "p")];
  expect(await projectPurge(rows(ops), info, codec)).toBeDefined();
  expect(
    await projectPurge(rows([...ops, change(2, "t", "title")]), info, codec),
  ).toBeUndefined();
});

it("espera a todas las confirmaciones y al plazo, sin eliminar proyectos con ediciones posteriores", async () => {
  const codec = createOpCodec("account", await createWorkspaceSecret());
  for (const override of [
    { through: "9" },
    { enabled: false },
    { ready: false },
    { compatible: false },
    { compatible: undefined },
  ]) {
    expect(
      await projectPurge(rows(deleted), { ...info, ...override }, codec),
    ).toBeUndefined();
  }
  for (const edit of [
    change(12, "p", "name"),
    change(12, "board/p", "b:offline"),
    change(12, "t", "title"),
    change(12, "t", "doc:pending"),
    change(12, "other", "projectId", "p"),
    change(12, "event/e", "event:title"),
    change(12, "routine/r", "routine:removed", false),
  ]) {
    expect(
      await projectPurge(rows([...deleted, edit]), info, codec),
    ).toBeUndefined();
  }
});
