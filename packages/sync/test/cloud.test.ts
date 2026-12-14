import { afterEach, expect, it, vi } from "vitest";
import {
  createSyncClient,
  configureCloud,
  readCloudUsage,
  accountUsage,
  supabaseAdapter,
  readQuotaDirectory,
  saveQuota,
  quotaError,
} from "../src";

afterEach(() => vi.unstubAllGlobals());

it("distingue cuotas individuales, exenciones y restauración de la predeterminada", async () => {
  const row = {
    kind: "account",
    id: "other",
    owner: "other",
    email: "other@example.org",
    inherited: true,
    managed: false,
    mb: 20,
    hard: true,
    bytes: 12,
  };
  const requests: unknown[] = [];
  vi.stubGlobal("fetch", async (input: string, init: RequestInit) => {
    requests.push([
      new URL(input).pathname.split("/").pop(),
      JSON.parse(String(init.body)),
    ]);
    return Response.json([row]);
  });
  const api = createSyncClient(
    "https://example.supabase.co",
    "sb_publishable_sample",
  );
  await configureCloud(api, "me", {
    projectMB: 400,
    accountMB: 20,
    accountHard: true,
    region: null,
  });
  const [account] = await readQuotaDirectory(api, "me");
  expect(account).toEqual(row);
  await saveQuota(api, "me", account, { mb: 10, hard: true });
  await saveQuota(api, "me", account, { mb: null, hard: false });
  await saveQuota(api, "me", account, null);
  const target = { expected_user: "me", kind: "account", subject: "other" };
  expect(requests).toEqual([
    [
      "organify_cloud_defaults",
      {
        expected_user: "me",
        project_mb: 400,
        project_hard: true,
        account_mb: 20,
        account_hard: true,
        region: null,
      },
    ],
    ["organify_cloud_directory", { expected_user: "me" }],
    [
      "organify_cloud_set_quota",
      { ...target, amount: 10, blocking: true, reset_quota: false },
    ],
    [
      "organify_cloud_set_quota",
      { ...target, amount: null, blocking: false, reset_quota: false },
    ],
    [
      "organify_cloud_set_quota",
      { ...target, amount: null, blocking: false, reset_quota: true },
    ],
  ]);
});

it("aplica 500 MB reales por defecto sin cambiar el modo de las cuentas", async () => {
  const requests: unknown[] = [];
  vi.stubGlobal("fetch", async (_input: string, init: RequestInit) => {
    requests.push(JSON.parse(String(init.body)));
    return new Response(null, { status: 204 });
  });
  const api = createSyncClient(
    "https://example.supabase.co",
    "sb_publishable_sample",
  );
  await configureCloud(api, "admin", {
    projectMB: null,
    accountMB: 50,
    accountHard: false,
    region: "eu-west-3",
  });
  expect(requests).toEqual([
    {
      expected_user: "admin",
      project_mb: 500,
      project_hard: true,
      account_mb: 50,
      account_hard: false,
      region: "eu-west-3",
    },
  ]);
});

it("reconoce el rechazo de Supabase sin confundirlo con otros errores de tamaño", async () => {
  vi.stubGlobal("fetch", async () =>
    Response.json(
      { code: "PT413", message: "organify_quota_account" },
      { status: 413 },
    ),
  );
  const api = createSyncClient(
    "https://example.supabase.co",
    "sb_publishable_sample",
  );
  const result = await supabaseAdapter(api, "me").push([]).catch(quotaError);
  expect(result).toBe("accountQuota");
  expect(
    quotaError({ code: "PT413", message: "Batch too large" }),
  ).toBeUndefined();
  expect(
    quotaError({ code: "42501", message: "organify_quota_space" }),
  ).toBeUndefined();
});

it("consulta solo la cuenta esperada y envía cuotas opcionales sin cambiar el protocolo", async () => {
  const requests: unknown[] = [];
  vi.stubGlobal("fetch", async (input: string, init: RequestInit) => {
    requests.push([
      new URL(input).pathname,
      JSON.parse(String(init.body)),
      new Headers(init.headers).get("x-organify-sync-protocol"),
    ]);
    return Response.json({
      personal: { bytes: 10, operations: 2 },
      projectBytes: null,
      projectMB: null,
      region: null,
      accountMB: 8,
      spaces: [
        { membershipId: "a", owned: false, bytes: 80, operations: 30 },
        { membershipId: "b", owned: true, bytes: 20, operations: 1 },
      ],
    });
  });
  const api = createSyncClient(
    "https://example.supabase.co",
    "sb_publishable_sample",
  );
  const usage = await readCloudUsage(api, "one");
  expect(accountUsage(usage)).toEqual({ bytes: 30, operations: 3 });
  await configureCloud(api, "one", {
    projectMB: 500,
    accountMB: null,
    region: null,
  });
  expect(requests).toEqual([
    ["/rest/v1/rpc/organify_cloud_usage", { expected_user: "one" }, null],
    [
      "/rest/v1/rpc/organify_cloud_configure",
      { expected_user: "one", project_mb: 500, account_mb: null, region: null },
      null,
    ],
  ]);
});
it("descarta respuestas incompletas sin mostrar una cuota falsa", async () => {
  vi.stubGlobal("fetch", async () =>
    Response.json({ personal: {}, spaces: [], projectBytes: 0 }),
  );
  const api = createSyncClient(
    "https://example.supabase.co",
    "sb_publishable_sample",
  );
  await expect(readCloudUsage(api, "one")).rejects.toThrow("incompleta");
});

it("distingue la ausencia de estadísticas de un fallo de sincronización", async () => {
  vi.stubGlobal("fetch", async (input: string) =>
    new URL(input).pathname.endsWith("organify_cloud_usage")
      ? Response.json({ code: "PGRST202" }, { status: 404 })
      : Response.json([]),
  );
  const api = createSyncClient(
    "https://example.supabase.co",
    "sb_publishable_sample",
  );
  await expect(readCloudUsage(api, "one")).rejects.toMatchObject({
    code: "PGRST202",
  });
  await expect(supabaseAdapter(api, "one").pull("0", 100)).resolves.toEqual([]);
});
