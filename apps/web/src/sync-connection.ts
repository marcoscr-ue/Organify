import { msg } from "./i18n";
import {
  createKeyEnvelope,
  createOpCodec,
  unlockKey,
  type KeyEnvelope,
} from "@organify/crypto";
import {
  checkSyncProtocol,
  createSyncClient,
  isSyncProtocolError,
  supabaseAdapter,
  SyncEngine,
} from "@organify/sync";
import type { SavedDeviceUnlock, TaskRepositories } from "@organify/storage";
import { openDeviceUnlock } from "./device-unlock";
import { openAccountDatabase } from "./account-databases";
import { appVersion } from "./app-version";

export interface SyncProject {
  url: string;
  publicKey: string;
}

export const quotaMessages = {
  spaceQuota: msg("Changes exceed the workspace limit."),
  accountQuota: msg("Changes exceed the owner's account limit."),
  projectQuota: msg("Changes exceed the cloud storage limit."),
};
export type QuotaStatus = keyof typeof quotaMessages;
export function quotaNotice(status: string) {
  if (!(status in quotaMessages)) return;
  return (
    quotaMessages[status as QuotaStatus] +
    msg(
      " Changes remain on this device. Downloads continue and uploads retry automatically.",
    )
  );
}

export function createAccountClient(project: SyncProject, slot = "") {
  const storageKey = slot
    ? `organify:account-session:${JSON.stringify([project.url, slot])}`
    : `organify:sync-session:${project.url}`;
  const memory = new Map<string, string>();
  let persistentStorage: Storage | undefined;
  try {
    persistentStorage = localStorage;
    persistentStorage.getItem(storageKey);
  } catch {
    persistentStorage = undefined;
  }
  let rememberSession = Boolean(persistentStorage);
  const api = createSyncClient(project.url, project.publicKey, {
    detectSessionInUrl: false,
    persistSession: true,
    storageKey,
    storage: {
      getItem(key) {
        return rememberSession
          ? (persistentStorage?.getItem(key) ?? null)
          : (memory.get(key) ?? null);
      },
      setItem(key, value) {
        if (rememberSession) persistentStorage?.setItem(key, value);
        else memory.set(key, value);
      },
      removeItem(key) {
        if (rememberSession) persistentStorage?.removeItem(key);
        else memory.delete(key);
      },
    },
  });
  return {
    api,
    slot,
    projectUrl: project.url,
    project,
    setRememberSession(remember: boolean) {
      if (remember && !persistentStorage) {
        throw new Error(msg("This device cannot save the session."));
      }
      if (!remember) persistentStorage?.removeItem(storageKey);
      rememberSession = remember;
    },
  };
}

type SyncClient = ReturnType<typeof createSyncClient>;

async function readKeyEnvelope(api: SyncClient, userId: string) {
  await checkSyncProtocol(api);
  const { data, error } = await api
    .from("key_envelopes")
    .select("envelope")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  return data ? (data.envelope as KeyEnvelope) : undefined;
}

function envelopeId(envelope: KeyEnvelope) {
  return JSON.stringify([
    envelope.v,
    envelope.recovery.v,
    envelope.recovery.nonce,
    envelope.recovery.ciphertext,
  ]);
}

function createEngine(
  api: SyncClient,
  store: TaskRepositories["sync"],
  userId: string,
  key: Uint8Array,
) {
  return new SyncEngine(
    store,
    supabaseAdapter(api, userId, appVersion()),
    createOpCodec(userId, key),
  );
}

export async function resumeSync(api: SyncClient, saved: SavedDeviceUnlock) {
  const { data, error } = await api.auth.getUser();
  if (error) throw error;
  if (data.user.id !== saved.userId) {
    throw new Error(msg("Saved unlock belongs to another account."));
  }
  const envelope = await readKeyEnvelope(api, saved.userId);
  if (!envelope || envelopeId(envelope) !== saved.envelopeId) {
    throw new Error(msg("Sync key changed."));
  }
  const key = await openDeviceUnlock(saved);
  const { database, store } = await openAccountDatabase(
    saved.projectUrl,
    saved.userId,
  );
  return { database, engine: createEngine(api, store, saved.userId, key), key };
}

export async function unlockSync(
  api: SyncClient,
  projectUrl: string,
  userId: string,
  secret: string,
  method: "passphrase" | "recovery",
  initialize: boolean,
) {
  const existing = await readKeyEnvelope(api, userId);
  if (!existing && (!initialize || method === "recovery")) {
    throw new Error(
      msg(
        "This account has no key yet. Select first device setup to create one.",
      ),
    );
  }
  const { envelope, key, recoveryKey } = existing
    ? {
        envelope: existing,
        key: await unlockKey(userId, existing, secret, method),
        recoveryKey: "",
      }
    : await createKeyEnvelope(userId, secret);
  const { database, store } = await openAccountDatabase(projectUrl, userId);
  if (!existing) {
    const { error: saveError } = await api
      .from("key_envelopes")
      .insert({ user_id: userId, envelope });
    if (saveError) throw saveError;
  }

  return {
    database,
    engine: createEngine(api, store, userId, key),
    key,
    envelopeId: envelopeId(envelope),
    recoveryKey,
  };
}

export function readSyncProject(url: string, key: string): SyncProject {
  const urlMessage = msg(
    "Enter the Supabase project URL without paths like /rest/v1.",
  );
  let projectUrl: URL;
  try {
    projectUrl = new URL(url.trim());
  } catch {
    throw new Error(urlMessage);
  }
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(
    projectUrl.hostname,
  );
  if (
    (projectUrl.protocol !== "https:" &&
      !(local && projectUrl.protocol === "http:")) ||
    projectUrl.username ||
    projectUrl.password ||
    projectUrl.pathname !== "/" ||
    projectUrl.search ||
    projectUrl.hash
  ) {
    throw new Error(urlMessage);
  }

  const publicKey = key.trim();
  if (!/^sb_publishable_[\w-]+$/.test(publicKey) && !isAnonKey(publicKey)) {
    throw new Error(
      msg("Enter the Supabase project public key (sb_publishable_… or anon)."),
    );
  }

  return { url: projectUrl.origin, publicKey };
}

function isAnonKey(key: string) {
  if (!/^[\w-]+\.[\w-]+\.[\w-]+$/.test(key)) return false;
  try {
    const payload = key.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(payload))?.role === "anon";
  } catch {
    return false;
  }
}

export const protocolMessage = msg(
  "This version is incompatible with sync. Update Organify and try again. You can continue working locally.",
);

export function cloudSaveError(error: unknown) {
  const cause = error && typeof error === "object" ? error : {};
  const code =
    "code" in cause && typeof cause.code === "string" ? cause.code : undefined;
  const message =
    "message" in cause && typeof cause.message === "string"
      ? cause.message
      : "";
  if (/UPDATE requires a WHERE clause/i.test(message)) {
    return {
      repair: true,
      message: msg(
        "Supabase blocked an unfiltered update. Apply the global limit migration in SQL Editor and save again.",
      ),
    };
  }
  if (code === "42501")
    return {
      message: msg(
        "Supabase denied the change (42501). Check that the active account manages storage for this project.",
      ),
    };
  if (
    code === "PGRST301" ||
    code === "PGRST303" ||
    ("status" in cause && cause.status === 401)
  )
    return {
      message: msg(
        "Supabase could not validate the session. Sign in again and save.",
      ),
    };
  if (
    code === "PGRST202" ||
    code === "42883" ||
    code === "42703" ||
    code === "42P01"
  )
    return {
      message: msg(
        "Supabase could not find quota settings ({0}). Check cloud migrations and refresh the panel.",
        code,
      ),
    };
  if (code === "P0002" && message === "organify_cloud_settings_missing")
    return {
      message: msg(
        "Missing project settings row in organify_cloud_settings (P0002).",
      ),
    };
  if (code === "23514" || code === "22003" || code === "22P02")
    return {
      message: msg("Enter quotas in MB as positive integers ({0}).", code),
    };
  if (code === "" || /failed to fetch|networkerror/i.test(message))
    return {
      message: msg(
        "Could not reach Supabase. Check your connection and try again.",
      ),
    };
  // Avoid displaying raw responses that can contain URLs or account data.
  const suffix =
    code && /^(?:[A-Z0-9]{5}|PGRST\d{3})$/.test(code) ? ` (${code})` : "";
  return {
    message: msg(
      "Could not save quotas{0}. See Supabase logs for details.",
      suffix,
    ),
  };
}

export function syncConnectionMessage(error: unknown) {
  if (isSyncProtocolError(error)) return protocolMessage;
  if (typeof error === "object" && error !== null) {
    const code = "code" in error ? error.code : undefined;
    if (code === "invalid_credentials") {
      return msg(
        "Supabase rejected the email or password. Check the user exists in the configured project.",
      );
    }
    if (code === "email_not_confirmed") {
      return msg("Confirm your Supabase account email before connecting.");
    }
    if (code === "PGRST202" || code === "PGRST205" || code === "42P01") {
      return msg(
        "Supabase sync setup missing. Check Organify migrations were applied in order.",
      );
    }
    if ("status" in error && error.status === 401) {
      return msg(
        "Supabase denied access. Check the URL and public key belong to the same project.",
      );
    }
    if (
      ("name" in error && error.name === "AuthRetryableFetchError") ||
      code === ""
    ) {
      return msg(
        "Could not reach Supabase. Check your connection, project URL and project status.",
      );
    }
  }
  return error instanceof Error
    ? error.message
    : msg("Could not start sync. Check Supabase settings.");
}
