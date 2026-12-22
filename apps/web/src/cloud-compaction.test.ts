import { afterEach, expect, it, vi } from "vitest";
import { mergeOp, type Op, type Replica } from "@organify/core";
import { createOpCodec, createWorkspaceSecret } from "@organify/crypto";
import { decodeDocument, encodeDocument } from "@organify/storage";
import { createSyncClient, type Entry } from "@organify/sync";
import * as Y from "yjs";
import { analyzeHistory } from "./cloud-compaction";
import { maintenance } from "./cloud-maintenance";

function field(n: number, name = "title", value: string | null = "a"): Op {
  return {
    id: crypto.randomUUID(),
    deviceId: "phone",
    v: 1,
    hlc: n + ":0",
    entity: "item",
    entityId: "a",
    kind: "set",
    field: name,
    value,
  };
}
async function fixture(ops: Op[]) {
  const key = await createWorkspaceSecret();
  const codec = createOpCodec("account", key);
  const entries: Entry[] = await Promise.all(
    ops.map(async (op, i) => ({
      cursor: String(i + 1),
      opId: op.id,
      deviceId: op.deviceId,
      ciphertext: await codec.seal(op),
    })),
  );
  const adapter = {
    pull: async (cursor: string, limit: number) =>
      entries.slice(Number(cursor), Number(cursor) + limit),
  };
  const analyze = () =>
    analyzeHistory(adapter, codec, new AbortController().signal);
  return { entries, codec, analyze, key };
}

it("reconstruye los mismos campos y borrados desde cualquier cursor con ediciones atrasadas", async () => {
  const ops: Op[] = [
    ...Array.from({ length: 105 }, (_, i) => field(i, "title", String(i))),
    field(50),
    field(100, "prop:a"),
    field(106, "prop:a", null),
    { ...field(107), entity: "project" },
    { ...field(108), kind: "delete" },
    { ...field(109), kind: "delete" },
  ];
  const { analyze, entries } = await fixture(ops);
  const plan = await analyze();
  expect(plan.observed).toHaveLength(ops.length);
  expect(plan.discard.length).toBe(ops.length - 4);
  const delayed = field(111, "notes", "sin conexión");
  function replica(list: Op[]) {
    const states = new Map<string, Replica>();
    for (const op of list)
      states.set(
        op.entity,
        mergeOp(states.get(op.entity) ?? { fields: {} }, op),
      );
    return states;
  }
  for (let i = 0; i <= ops.length; i++) {
    const received = ops.filter(
      (_, index) => index < i || !plan.discard.includes(entries[index].cursor),
    );
    expect(replica(received)).toEqual(replica(ops));
    expect(replica([...received, delayed])).toEqual(replica([...ops, delayed]));
  }
});

it("mantiene las ediciones Yjs pendientes y concurrentes incluso al repetir la descarga", async () => {
  const original = new Y.Doc();
  const updates: Uint8Array[] = [];
  original.on("update", (u: Uint8Array) => updates.push(u));
  original.getText().insert(0, "abc");
  const remote = new Y.Doc();
  Y.applyUpdate(remote, updates[0]);
  remote.getText().insert(1, "otra");
  const late = Y.encodeStateAsUpdate(remote, Y.encodeStateVector(original));
  original.getText().delete(1, 1);
  original.getText().insert(1, "nueva");
  Y.applyUpdate(original, late);
  const ordered = [updates[2], updates[1], updates[0]];
  const ops = ordered.map((update, i) =>
    field(i, "doc:" + i, encodeDocument(update)),
  );
  const { analyze, codec } = await fixture(ops);
  const plan = await analyze();
  expect(plan.savings).toBeGreaterThan(0);
  expect(plan.snapshots).toHaveLength(1);
  const op = await codec.open(plan.snapshots[0]);
  if (op.kind !== "set" || typeof op.value !== "string") throw Error();
  const snapshot = decodeDocument(op.value);
  for (let cursor = 0; cursor <= ops.length; cursor++) {
    const target = new Y.Doc();
    for (const update of [
      ...ordered.slice(0, cursor),
      late,
      snapshot,
      snapshot,
    ])
      Y.applyUpdate(target, update);
    expect(target.getText().toString()).toBe(original.getText().toString());
    expect(Y.encodeStateVector(target)).toEqual(Y.encodeStateVector(original));
    target.destroy();
  }
  original.destroy();
  remote.destroy();
});

it("rechaza el análisis si no se puede autenticar una operación", async () => {
  const { entries, analyze } = await fixture([field(1), field(2), field(3)]);
  entries[2].ciphertext = entries[1].ciphertext;
  await expect(analyze()).rejects.toThrow();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
it("separa la vista previa manual y la ejecución semanal, respeta desactivación, visibilidad y reintentos", async () => {
  const { entries, key } = await fixture([field(1), field(2)]);
  const api = createSyncClient("https://organify.example.com", "public");
  const session = { api, userId: "account", key };
  const prefs = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => prefs.get(k),
    setItem: (k: string, v: string) => prefs.set(k, v),
    removeItem: (k: string) => prefs.delete(k),
  });
  vi.stubGlobal("document", { hidden: false });
  vi.useFakeTimers({ toFake: ["Date"] });
  let failure = false;
  const commit = vi.fn();
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    switch (new URL(url).pathname.split("/").at(-1)) {
      case "organify_workspace_list":
        return Response.json([]);
      case "organify_pull": {
        const cursor = Number(JSON.parse(String(init.body)).after_cursor);
        return Response.json(entries.slice(cursor, cursor + 1));
      }
      case "organify_compact":
        commit(JSON.parse(String(init.body)));
        return failure
          ? Response.json({ code: "PT409" }, { status: 409 })
          : Response.json(entries[0].ciphertext.length);
      default:
        throw Error();
    }
  });
  const job = maintenance(session, vi.fn());
  await job.check();
  await job.analyze();
  expect(job.snapshot().analysis?.savings).toBeGreaterThan(0);
  expect(commit).not.toHaveBeenCalled();
  await job.compact();
  expect(commit).toHaveBeenCalledWith({
    expected_user: "account",
    space: null,
    membership: null,
    observed: ["1", "2"],
    discard: ["1"],
    snapshots: [],
  });
  job.toggle(true);
  const restarted = maintenance(session, vi.fn());
  await restarted.check();
  vi.setSystemTime(Date.now() + 7 * 86400000);
  vi.stubGlobal("document", { hidden: true });
  await restarted.check();
  expect(commit).toHaveBeenCalledTimes(1);
  vi.stubGlobal("document", { hidden: false });
  const interrupted = maintenance(session, vi.fn());
  const attempt = interrupted.check();
  interrupted.cancel();
  await attempt;
  expect(commit).toHaveBeenCalledTimes(1);
  failure = true;
  await restarted.check();
  expect(restarted.snapshot().error).toBeTruthy();
  await restarted.check();
  expect(commit).toHaveBeenCalledTimes(2);
  failure = false;
  vi.setSystemTime(Date.now() + 3600000);
  await Promise.all([restarted.check(), restarted.check()]);
  expect(restarted.snapshot().saved).toBeGreaterThan(0);
  restarted.toggle(false);
  vi.setSystemTime(Date.now() + 8 * 86400000);
  await restarted.check();
  expect(commit).toHaveBeenCalledTimes(3);
});
