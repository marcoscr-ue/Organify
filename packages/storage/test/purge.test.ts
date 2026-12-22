import "fake-indexeddb/auto";
import { expect, it } from "vitest";
import type { Op } from "@organify/core";
import { createTaskRepositories } from "../src";
import {
  SyncEngine,
  type Change,
  type SyncAdapter,
  type DeviceReply,
} from "../../sync/src/engine";

it("revisa el dispositivo desvinculado, conserva las ediciones en conflicto y reenvía las independientes", async () => {
  const repo = createTaskRepositories(crypto.randomUUID());
  const projectId = await repo.projects.create("Borrado");
  const item = await repo.items.create({ title: "Original", projectId });
  const active = await repo.items.create({ title: "Vigente" });
  const history = await repo.sync.pending(100);
  await repo.sync.acknowledge(history.map((op) => op.id));
  await repo.items.update(item, { title: "Conservar copia" });
  await repo.items.update(active, { title: "Cambio pendiente" });
  const queue = await repo.sync.pending(100);
  const receipt: Op = {
    v: 1,
    id: "id",
    deviceId: "purge",
    hlc: "0:0",
    entity: "item",
    entityId: "purge",
    kind: "set",
    field: "purge:1",
    value: ["project:" + projectId, "item:" + item],
  };
  const codec = {
    seal: async (op: Op) => JSON.stringify(op),
    open: async (c: Change) => JSON.parse(c.ciphertext) as Op,
  };
  const remaining = history
    .filter((op) => op.entityId === active)
    .map((op, i) => ({
      cursor: String(i + 1),
      opId: op.id,
      deviceId: op.deviceId,
      ciphertext: JSON.stringify(op),
    }));
  const sent: Change[] = [];
  let corrupt = true;
  let revoked = true;
  const adapter: SyncAdapter = {
    async register(point, relink, downloaded): Promise<DeviceReply> {
      if (downloaded)
        expect(downloaded).toEqual(remaining.map((r) => r.cursor));
      if (relink) revoked = false;
      return {
        generation: 1,
        revoked,
        receipts:
          point.generation === 1
            ? []
            : [
                {
                  opId: "id",
                  deviceId: "purge",
                  ciphertext: JSON.stringify(receipt),
                },
              ],
      };
    },
    async push(changes) {
      sent.push(...changes);
    },
    async pull(cursor) {
      if (corrupt) throw new Error("Interrupción");
      return remaining.slice(Number(cursor));
    },
    subscribe() {
      return () => {};
    },
  };
  const engine = new SyncEngine(repo.sync, adapter, codec);
  await expect(engine.sync()).rejects.toThrow("Revisa");
  expect(engine.needsReview).toBe(true);
  await expect(engine.recover([])).rejects.toThrow("Revisa");
  const ids = queue.map((op) => op.id);
  await expect(engine.recover(ids)).rejects.toThrow("Interrupción");
  expect(await repo.sync.pending(100)).toEqual(queue);
  expect((await repo.sync.checkpoint!()).generation).toBe(0);
  expect(sent).toHaveLength(0);
  corrupt = false;
  await engine.recover(ids);
  expect((await repo.sync.checkpoint!()).generation).toBe(1);
  expect((await repo.sync.recovery!())[0]).toContain("Conservar copia");
  expect(await Promise.all(sent.map(codec.open))).toEqual(
    queue.filter((op) => op.entityId === active),
  );
  expect(await repo.sync.pendingCount()).toBe(0);
  await expect(repo.sync.apply([], "500", 0)).rejects.toThrow("Otra ventana");
});
it("revierte la reconstrucción completa si falla una nota", async () => {
  const repo = createTaskRepositories(crypto.randomUUID());
  const id = await repo.items.create({ title: "Local" });
  const original = await repo.sync.pending(100);
  await repo.sync.apply(original, "80");
  const bad: Op = {
    v: 1,
    id: "doc",
    deviceId: "d",
    hlc: "2:0",
    kind: "set",
    field: "doc:test",
    value: "?",
    entity: "item",
    entityId: id,
  };
  await expect(repo.sync.rebuild!([bad], "100", 0, 1, [])).rejects.toThrow();
  expect(await repo.sync.cursor()).toBe("80");
  expect(await repo.sync.pending(100)).toEqual(original);
  await repo.items.update(id, { title: "Sigue aquí" });
});
