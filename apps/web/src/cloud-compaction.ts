import { msg } from "./i18n";
import { compareOps, type Op } from "@organify/core";
import { createOpCodec } from "@organify/crypto";
import { decodeDocument, encodeDocument } from "@organify/storage";
import {
  supabaseAdapter,
  workspaceAdapter,
  SYNC_PROTOCOL,
  type Change,
  type OpCodec,
  type SyncAdapter,
} from "@organify/sync";
import { mergeUpdates } from "yjs";
import { listWorkspaces, type WorkspaceSession } from "./workspace-connection";
import { devicePanel, projectPurge, type DevicePanel } from "./cloud-purge";

type RecordInfo = { op: Op; cursor: string; bytes: number };
const size = (value: string) => new TextEncoder().encode(value).length;

// Read only committed entries. Local replicas can contain edits that are still queued.
export async function analyzeHistory(
  adapter: Pick<SyncAdapter, "pull">,
  codec: OpCodec,
  signal: AbortSignal,
  info?: DevicePanel,
) {
  const rows: RecordInfo[] = [];
  const winners = new Map<string, RecordInfo>();
  const documents = new Map<string, RecordInfo[]>();
  const observed: string[] = [];
  const discard: string[] = [];
  const snapshots: Change[] = [];
  let bytes = 0;
  let savings = 0;
  let cursor = "0";
  for (;;) {
    signal.throwIfAborted();
    const page = await adapter.pull(cursor, 100);
    signal.throwIfAborted();
    for (const entry of page) {
      if (BigInt(entry.cursor) <= BigInt(cursor))
        throw new Error(msg("Invalid cursor"));
      cursor = entry.cursor;
      const op = await codec.open(entry);
      const row = { op, cursor, bytes: size(entry.ciphertext) };
      bytes += row.bytes;
      rows.push(row);
    }
    if (!page.length) break;
  }
  const purge = info && (await projectPurge(rows, info, codec));
  const purged = new Set(purge?.request.discard);
  for (const row of rows) {
    const { op, cursor } = row;
    if (purged.has(cursor)) continue;
    observed.push(cursor);
    if (
      op.kind === "set" &&
      op.entity === "item" &&
      op.field.startsWith("doc:")
    ) {
      const group = documents.get(op.entityId) ?? [];
      group.push(row);
      documents.set(op.entityId, group);
      continue;
    }
    // A deletion has its own register. A delayed edit can make older fields visible again.
    const key = JSON.stringify([
      op.entity,
      op.entityId,
      op.kind,
      op.kind === "set" ? op.field : null,
    ]);
    const previous = winners.get(key);
    if (!previous) winners.set(key, row);
    else {
      const newer = compareOps(op, previous.op) > 0;
      const loser = newer ? previous : row;
      if (newer) winners.set(key, row);
      discard.push(loser.cursor);
      savings += loser.bytes;
    }
  }

  for (const rows of documents.values()) {
    signal.throwIfAborted();
    if (rows.length < 2) continue;
    // Merge the updates themselves, including pending dependencies and delete sets.
    const updates = rows.map(({ op }) => {
      if (op.kind !== "set" || typeof op.value !== "string")
        throw new Error(msg("Invalid document"));
      return decodeDocument(op.value);
    });
    const latest = rows.reduce((a, b) =>
      compareOps(a.op, b.op) > 0 ? a : b,
    ).op;
    const merged: Op = {
      ...latest,
      kind: "set",
      id: crypto.randomUUID(),
      field: "doc:" + crypto.randomUUID(),
      value: encodeDocument(mergeUpdates(updates)),
    };
    const snapshot = {
      opId: merged.id,
      deviceId: merged.deviceId,
      ciphertext: await codec.seal(merged),
    };
    const saved =
      rows.reduce((n, r) => n + r.bytes, 0) - size(snapshot.ciphertext);
    if (saved <= 0) continue;
    if (JSON.stringify(await codec.open(snapshot)) !== JSON.stringify(merged))
      throw new Error(msg("Invalid encrypted backup"));
    snapshots.push(snapshot);
    for (const row of rows) discard.push(row.cursor);
    savings += saved;
  }
  return { bytes, savings, observed, discard, snapshots, purge };
}

export async function analyzeAccount(
  session: WorkspaceSession,
  signal: AbortSignal,
  allowPurge = false,
) {
  const { api, userId, key } = session;
  const owned = (await listWorkspaces(session)).filter((s) => s.owner);
  const plans = [];
  const removedProjects: string[] = [];
  let bytes = 0;
  let savings = 0;
  for (const workspace of [null, ...owned]) {
    const adapter = workspace
      ? workspaceAdapter(api, workspace.id, workspace.membershipId)
      : supabaseAdapter(api, userId);
    const codec = workspace
      ? createOpCodec("workspace:" + workspace.id, workspace.key)
      : createOpCodec(userId, key);
    const scope = {
      space: workspace?.id ?? null,
      membership: workspace?.membershipId ?? null,
    };
    const info = allowPurge
      ? await devicePanel(session, scope.space, scope.membership)
      : undefined;
    const plan = await analyzeHistory(adapter, codec, signal, info);
    if (plan.purge) {
      for (const name of plan.purge.names)
        removedProjects.push(
          (workspace?.name ?? msg("Personal")) + " · " + name,
        );
      savings += plan.purge.bytes;
      plans.push({ ...scope, ...plan.purge.request });
    }
    bytes += plan.bytes;
    savings += plan.savings;
    if (plan.savings)
      plans.push({
        ...scope,
        observed: plan.observed,
        discard: plan.discard,
        snapshots: plan.snapshots,
      });
  }
  return {
    bytes,
    savings,
    plans,
    projects: removedProjects.length,
    removedProjects,
  };
}

export type Analysis = Awaited<ReturnType<typeof analyzeAccount>>;

export async function compactAccount(
  session: WorkspaceSession,
  analysis: Analysis,
  signal: AbortSignal,
) {
  let saved = 0;
  for (const plan of analysis.plans) {
    signal.throwIfAborted();
    const { data, error } = await session.api
      .rpc("receipt" in plan ? "organify_purge" : "organify_compact", {
        expected_user: session.userId,
        ...plan,
      })
      .setHeader("x-organify-sync-protocol", String(SYNC_PROTOCOL));
    if (error) throw error;
    if (!Number.isSafeInteger(data) || data <= 0)
      throw new Error(msg("Invalid compaction response"));
    saved += data;
  }
  return saved;
}
