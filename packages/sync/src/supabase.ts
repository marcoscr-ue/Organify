import {
  createClient,
  type SupabaseClient,
  type SupabaseClientOptions,
} from "@supabase/supabase-js";
import type { Checkpoint, Entry, SyncAdapter } from "./engine";

export const SYNC_PROTOCOL = 1;

export function createSyncClient(
  url: string,
  publicKey: string,
  auth: SupabaseClientOptions<"public">["auth"] = { persistSession: false },
) {
  return createClient(url, publicKey, {
    auth,
  });
}

const protocolHeader = "x-organify-sync-protocol";

export async function checkSyncProtocol(client: SupabaseClient) {
  const { error } = await client
    .rpc("organify_check_sync_protocol")
    .setHeader(protocolHeader, String(SYNC_PROTOCOL));
  if (error) throw error;
}

export function isSyncProtocolError(error: unknown) {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "PT426"
  );
}

function registerDevice(
  client: SupabaseClient,
  expected_user: string,
  version?: string,
  space: string | null = null,
  membership: string | null = null,
) {
  return async (point: Checkpoint, relink = false, downloaded?: string[]) => {
    const ua = typeof navigator === "undefined" ? "" : navigator.userAgent;
    const device_label =
      /Android|iPhone|iPad|Windows|Macintosh|Linux/.exec(ua)?.[0] ?? "Organify";
    const request = client.rpc("organify_device_sync", {
      expected_user,
      space,
      membership,
      device_key: point.device,
      device_label,
      local_generation: point.generation,
      applied: point.cursor,
      clean: point.clean,
      relink,
      downloaded,
    });
    if (version) request.setHeader("x-organify-version", version);
    const { data, error } = await request;
    if (error?.code === "PGRST202" && !point.generation && !relink) return;
    if (error) throw error;
    if (
      !Number.isSafeInteger(data?.generation) ||
      data.generation < point.generation ||
      typeof data.revoked !== "boolean"
    )
      throw new Error("Registro de dispositivo inválido");
    return data;
  };
}

export function supabaseAdapter(
  client: SupabaseClient,
  userId: string,
  version?: string,
): SyncAdapter {
  return {
    register: registerDevice(client, userId, version),
    async push(changes, point) {
      const request = client
        .rpc("organify_push", { batch: changes, expected_user: userId })
        .setHeader(protocolHeader, String(SYNC_PROTOCOL));
      if (point)
        request
          .setHeader("x-organify-device", point.device)
          .setHeader("x-organify-generation", String(point.generation));
      const { error } = await request;
      if (error) throw error;
    },
    async pull(cursor, limit) {
      const { data, error } = await client
        .rpc("organify_pull", {
          after_cursor: cursor,
          page_size: limit,
          expected_user: userId,
        })
        .setHeader(protocolHeader, String(SYNC_PROTOCOL));
      if (error) throw error;
      return data as Entry[];
    },
    subscribe(wake) {
      const channel = client
        .channel("organify-changes:" + userId)
        .on(
          "postgres_changes",
          {
            event: "INSERT",
            schema: "public",
            table: "changes",
            filter: "user_id=eq." + userId,
          },
          wake,
        )
        .subscribe();
      return () => {
        void client.removeChannel(channel);
      };
    },
  };
}

export function workspaceAdapter(
  client: SupabaseClient,
  space: string,
  membership: string,
  userId?: string,
  version?: string,
): SyncAdapter {
  return {
    register: userId
      ? registerDevice(client, userId, version, space, membership)
      : undefined,
    async push(batch, point) {
      const request = client
        .rpc("organify_workspace_push", { space, membership, batch })
        .setHeader(protocolHeader, String(SYNC_PROTOCOL));
      if (point)
        request
          .setHeader("x-organify-device", point.device)
          .setHeader("x-organify-generation", String(point.generation));
      const { error } = await request;
      if (error) throw error;
    },
    async pull(after_cursor, page_size) {
      const { data, error } = await client
        .rpc("organify_workspace_pull", {
          space,
          membership,
          after_cursor,
          page_size,
        })
        .setHeader(protocolHeader, String(SYNC_PROTOCOL));
      if (error) throw error;
      return data as Entry[];
    },
    subscribe: () => () => {},
  };
}
