import { expect, it } from "vitest";
import {
  mergeOp,
  parseOp,
  type Op,
  type Json,
  type Project,
  type Replica,
} from "@organify/core";
import { createOpCodec } from "../../crypto/src";
import { readAppearance, workspaceProfileId } from "../src/appearance-journal";
import { materialize, type JournalTables } from "../src/journal";

function field(
  entity: "item" | "project",
  name: string,
  value: Json,
  revision: number,
  deviceId = "a",
): Op {
  return {
    v: 1,
    id: `${deviceId}-${revision}-${name}`,
    deviceId,
    hlc: `${revision}:0`,
    entity,
    entityId: entity === "item" ? workspaceProfileId : "project-1",
    kind: "set",
    field: name,
    value,
  };
}

it("conserva los metadatos cifrados del espacio con protocolo 1 sin crear tareas y converge por campo", async () => {
  const ops = [
    field("item", "workspace:description", "Descripción original", 1),
    field("item", "workspace:coverImage", "preset:sea", 2),
    field("item", "workspace:description", "Descripción sin conexión", 3, "b"),
    field("item", "workspace:coverImage", "https://example.com/cover.jpg", 3),
    field(
      "item",
      "workspace:coverFrame",
      { fit: "contain", zoom: 1.3, x: 40, y: 60 },
      3,
      "b",
    ),
  ];
  const codec = createOpCodec("workspace:test", new Uint8Array(32));
  let state: Replica = { fields: {} };
  for (const op of ops) {
    const restored = await codec.open({
      opId: op.id,
      deviceId: op.deviceId,
      ciphertext: await codec.seal(op),
    });
    expect(parseOp(restored)).toEqual(op);
    state = mergeOp(state, restored);
    // Older clients also return before accessing task/project tables.
    await materialize({} as JournalTables, restored, state);
  }
  const reversed = [...ops, ...ops]
    .reverse()
    .reduce<Replica>(mergeOp, { fields: {} });
  expect(readAppearance(reversed, "workspace:")).toEqual(
    readAppearance(state, "workspace:"),
  );
  expect(readAppearance(state, "workspace:")).toEqual({
    description: "Descripción sin conexión",
    coverImage: "https://example.com/cover.jpg",
    coverFrame: { fit: "contain", zoom: 1.3, x: 40, y: 60 },
  });
  state = mergeOp(state, field("item", "workspace:coverImage", null, 4));
  state = mergeOp(state, ops[1]);
  expect(readAppearance(state, "workspace:")).toEqual({
    description: "Descripción sin conexión",
    coverImage: undefined,
    coverFrame: { fit: "contain", zoom: 1.3, x: 40, y: 60 },
  });
  state = mergeOp(state, field("item", "workspace:coverFrame", null, 5));
  expect(readAppearance(state, "workspace:").coverFrame).toBeUndefined();
  expect(
    readAppearance(mergeOp(state, ops[4]), "workspace:").coverFrame,
  ).toBeUndefined();
  expect(readAppearance(undefined, "workspace:")).toEqual({
    description: undefined,
    coverImage: undefined,
    coverFrame: undefined,
  });
});

it("recupera imágenes y descripciones de proyectos del diario tras una edición de un cliente anterior", async () => {
  const ops = [
    field("project", "workspaceId", "personal", 1),
    field("project", "order", "a0", 2),
    field("project", "name", "Proyecto", 3),
    field("project", "description", "Objetivos", 4),
    field("project", "coverImage", "preset:forest", 5),
    field("project", "name", "Nombre desde 0.17.1", 6, "old-client"),
  ];
  const state = [...ops].reverse().reduce<Replica>(mergeOp, { fields: {} });
  let project: Project | undefined;
  const db = {
    projects: {
      put: async (row: Project) => {
        project = row;
      },
    },
  } as unknown as JournalTables;
  await materialize(db, ops[5], state);
  expect(project).toMatchObject({
    name: "Nombre desde 0.17.1",
    description: "Objetivos",
    coverImage: "preset:forest",
  });
  // An old materializer omits these fields in its table but keeps the replica.
  const legacyRow = {
    id: "project-1",
    name: "Nombre desde 0.17.1",
    workspaceId: "personal",
    order: "a0",
  };
  expect(project).toMatchObject({ ...legacyRow, ...readAppearance(state) });
  const cleared = mergeOp(
    mergeOp(state, field("project", "coverImage", null, 7)),
    field("project", "description", "", 8),
  );
  await materialize(db, ops[0], cleared);
  expect(project).toMatchObject({
    name: "Nombre desde 0.17.1",
    description: "",
    coverImage: undefined,
  });
  expect(readAppearance({ fields: {} })).toEqual({
    description: undefined,
    coverImage: undefined,
    coverFrame: undefined,
  });
});
