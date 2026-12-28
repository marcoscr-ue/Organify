import { msg } from "./i18n";
import {
  compareOps,
  mergeOp,
  replicaDeletedAt,
  type Op,
  type Replica,
} from "@organify/core";
import type { OpCodec } from "@organify/sync";
import { decodeDocument, moveRevision } from "@organify/storage";
import { mergeUpdates } from "yjs";
import type { WorkspaceSession } from "./workspace-connection";

export type DevicePanel = {
  compatible?: boolean;
  missingMembers?: number | null;
  enabled: boolean;
  ready: boolean;
  through: string;
  generation: number;
  days: number;
  devices: {
    id: string;
    label: string | null;
    version?: string | null;
    compatible?: boolean;
    mine: boolean;
    seen: string | null;
    current: boolean;
    revoked: boolean;
  }[];
};
export async function devicePanel(
  session: WorkspaceSession,
  space: string | null,
  membership: string | null,
  changes: { keep_days?: number; activate?: boolean; unlink?: string } = {},
): Promise<DevicePanel> {
  const { data, error } = await session.api.rpc("organify_device_panel", {
    expected_user: session.userId,
    space,
    membership,
    ...changes,
  });
  if (error) throw error;
  if (
    !Array.isArray(data?.devices) ||
    !Number.isSafeInteger(data.generation) ||
    !Number.isSafeInteger(data.days) ||
    !/^\d+$/.test(data.through)
  )
    throw new Error(msg("Registry unavailable."));
  return data;
}

type Row = { op: Op; cursor: string; bytes: number };
export async function projectPurge(
  rows: Row[],
  info: DevicePanel,
  codec: OpCodec,
) {
  if (!info.ready || !info.enabled || info.compatible !== true) return;
  const states = new Map<string, Replica>();
  const groups = new Map<string, Row[]>();
  for (const row of rows) {
    const op = row.op;
    const key = op.entity + ":" + op.entityId;
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
    if (op.kind === "set" && op.field.startsWith("doc:")) continue;
    states.set(key, mergeOp(states.get(key) ?? { fields: {} }, op));
  }
  const projects = new Map<string, Set<string>>();
  const blocked = new Set<string>();
  for (const [key, state] of states) {
    if (key.startsWith("project:") && replicaDeletedAt(state)) {
      const id = key.slice(8);
      const deletion = state.deletion!;
      if (
        groups
          .get("item:board/" + id)
          ?.some(({ op }) => compareOps(op, deletion) > 0)
      )
        blocked.add(id);
      projects.set(id, new Set([key, "item:board/" + id]));
    }
  }
  for (const [key, state] of states) {
    if (!key.startsWith("item:")) continue;
    const prefix = key.startsWith("item:routine/")
      ? "routine:"
      : key.startsWith("item:event/")
        ? "event:"
        : "";
    const id = state.fields[prefix + "projectId"]?.value;
    if (typeof id !== "string" || !projects.has(id)) continue;
    const marker = prefix ? state.fields[prefix + "removed"] : state.deletion;
    if (marker?.kind === "delete" && marker.moveRevision) {
      const updates = groups
        .get(key)!
        .flatMap(({ op }) =>
          op.kind === "set" &&
          op.field.startsWith("doc:") &&
          typeof op.value === "string"
            ? [decodeDocument(op.value)]
            : [],
        );
      if (
        moveRevision(
          state,
          updates.length ? mergeUpdates(updates) : undefined,
        ) !== marker.moveRevision
      )
        blocked.add(id);
    }
    // Keep an entire project when a task was restored or an associated edit is newer.
    if (
      !marker ||
      (marker.kind === "set" && marker.value !== true) ||
      groups.get(key)!.some((row) => compareOps(row.op, marker) > 0)
    ) {
      blocked.add(id);
      continue;
    }
    projects.get(id)!.add(key);
  }
  const keys: string[] = [];
  const discard: string[] = [];
  let bytes = 0;
  const names: string[] = [];
  for (const [id, entities] of projects) {
    if (!id || id === "tags" || id === "all" || blocked.has(id)) continue;
    const related = [...entities].flatMap((key) => groups.get(key) ?? []);
    if (related.some((row) => BigInt(row.cursor) > BigInt(info.through)))
      continue;
    const name = states.get("project:" + id)?.fields.name?.value;
    names.push(
      typeof name === "string" ? name : msg("Project ") + id.slice(-8),
    );
    for (const key of entities) keys.push(key);
    for (const row of related) {
      discard.push(row.cursor);
      bytes += row.bytes;
    }
  }
  if (!names.length) return;
  // Only encrypted identifiers survive. No names, notes or document contents.
  const op: Op = {
    v: 1,
    id: crypto.randomUUID(),
    deviceId: "purge",
    hlc: "0:0",
    entity: "item",
    entityId: "purge",
    kind: "set",
    field: "purge:" + (info.generation + 1),
    value: keys,
  };
  const receipt = {
    opId: op.id,
    deviceId: op.deviceId,
    ciphertext: await codec.seal(op),
  };
  if (JSON.stringify(await codec.open(receipt)) !== JSON.stringify(op))
    throw new Error(msg("Could not verify the receipt."));
  return {
    names,
    bytes,
    request: {
      observed: rows.map((r) => r.cursor),
      discard,
      receipt,
      expected_generation: info.generation,
      keep_days: info.days,
    },
  };
}
