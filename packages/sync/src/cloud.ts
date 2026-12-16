import type { SupabaseClient } from "@supabase/supabase-js";

export const DEFAULT_CLOUD_LIMIT_MB = 500;

export interface CloudLimits {
  projectMB: number | null;
  accountMB: number | null;
  accountHard?: boolean;
  region: string | null;
}

export interface Quota {
  mb: number | null;
  hard: boolean;
}

export interface QuotaRow extends Quota {
  kind: "account" | "personal" | "workspace";
  id: string;
  owner: string;
  email: string | null;
  managed: boolean;
  inherited: boolean;
  bytes: number;
}

export interface HistoryUsage {
  bytes: number;
  operations: number;
}

export interface CloudUsage extends CloudLimits {
  compaction?: boolean;
  purge?: boolean;
  projectHard?: boolean | null;
  defaultMB?: number | null;
  defaultHard?: boolean | null;
  personalMB?: number | null;
  personalHard?: boolean;
  projectBytes: number | null;
  organifyBytes?: number | null;
  personal: HistoryUsage;
  spaces: (HistoryUsage &
    Partial<Quota> & { membershipId: string; owned: boolean })[];
}

export function accountUsage({ personal, spaces }: CloudUsage): HistoryUsage {
  return spaces.reduce(
    (total, space) =>
      space.owned
        ? {
            bytes: total.bytes + space.bytes,
            operations: total.operations + space.operations,
          }
        : total,
    personal,
  );
}

function count(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function amount(value: unknown) {
  return value === null || (count(value) && value > 0);
}

function history(value: unknown): value is HistoryUsage {
  return (
    typeof value === "object" &&
    value !== null &&
    "bytes" in value &&
    count(value.bytes) &&
    "operations" in value &&
    count(value.operations)
  );
}

export async function readCloudUsage(
  api: SupabaseClient,
  userId: string,
): Promise<CloudUsage> {
  const { data, error } = await api.rpc("organify_cloud_usage", {
    expected_user: userId,
  });
  if (error) throw error;
  if (
    !history(data?.personal) ||
    !Array.isArray(data.spaces) ||
    !data.spaces.every(
      (entry: unknown) =>
        history(entry) &&
        "membershipId" in entry &&
        typeof entry.membershipId === "string" &&
        "owned" in entry &&
        typeof entry.owned === "boolean",
    ) ||
    (data.projectBytes !== null && !count(data.projectBytes)) ||
    (data.organifyBytes != null &&
      (!count(data.organifyBytes) || data.projectBytes === null)) ||
    !amount(data.projectMB) ||
    !amount(data.accountMB) ||
    (data.accountHard !== undefined &&
      (typeof data.accountHard !== "boolean" ||
        typeof data.personalHard !== "boolean" ||
        !amount(data.personalMB) ||
        !amount(data.defaultMB) ||
        (data.projectBytes !== null &&
          (typeof data.projectHard !== "boolean" ||
            typeof data.defaultHard !== "boolean")) ||
        !data.spaces.every(
          (s: Quota) => amount(s.mb) && typeof s.hard === "boolean",
        ))) ||
    (data.region !== null && typeof data.region !== "string")
  )
    throw new Error("Respuesta de almacenamiento incompleta.");
  return data;
}

export async function configureCloud(
  api: SupabaseClient,
  userId: string,
  limits: CloudLimits,
) {
  const advanced = limits.accountHard !== undefined;
  const { error } = await api.rpc(
    advanced ? "organify_cloud_defaults" : "organify_cloud_configure",
    {
      ...(advanced && {
        project_hard: true,
        account_hard: limits.accountHard,
      }),
      expected_user: userId,
      project_mb: limits.projectMB ?? DEFAULT_CLOUD_LIMIT_MB,
      account_mb: limits.accountMB,
      region: limits.region,
    },
  );
  if (error) throw error;
}

export async function readQuotaDirectory(
  api: SupabaseClient,
  userId: string,
): Promise<QuotaRow[]> {
  const { data, error } = await api.rpc("organify_cloud_directory", {
    expected_user: userId,
  });
  if (error) throw error;
  if (
    !Array.isArray(data) ||
    !data.every(
      (row: QuotaRow) =>
        row &&
        ["account", "personal", "workspace"].includes(row.kind) &&
        typeof row.id === "string" &&
        typeof row.owner === "string" &&
        (row.email === null || typeof row.email === "string") &&
        count(row.bytes) &&
        amount(row.mb) &&
        typeof row.hard === "boolean" &&
        typeof row.managed === "boolean" &&
        typeof row.inherited === "boolean",
    )
  )
    throw new Error("Directorio de cuotas incompleto.");
  return data;
}

export async function saveQuota(
  api: SupabaseClient,
  userId: string,
  row: Pick<QuotaRow, "kind" | "id">,
  quota: Quota | null,
) {
  const { error } = await api.rpc("organify_cloud_set_quota", {
    expected_user: userId,
    kind: row.kind,
    subject: row.id,
    amount: quota?.mb ?? null,
    blocking: quota?.hard ?? false,
    reset_quota: quota === null,
  });
  if (error) throw error;
}
