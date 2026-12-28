import "./test-spanish";
import { describe, expect, it, vi } from "vitest";
import {
  createAccountClient,
  cloudSaveError,
  readSyncProject,
  syncConnectionMessage,
} from "./sync-connection";

const url = "https://example.supabase.co";

it("identifica el bloqueo de safeupdate al guardar cuotas", () => {
  const result = cloudSaveError({
    code: "21000",
    message: "UPDATE requires a WHERE clause",
  });
  expect(result.repair).toBe(true);
  expect(result.message).toContain("SQL Editor");
});

it.each([
  [{ code: "42501" }, "denegó"],
  [{ code: "23514" }, "números enteros positivos"],
  [{ code: "PGRST202" }, "migraciones"],
  [{ code: "PGRST301" }, "sesión"],
  [{ code: "" }, "contactar"],
  [{ code: "XX000", message: "datos privados" }, "XX000"],
])("distingue el motivo del error de cuotas %j", (error, expected) => {
  const result = cloudSaveError(error);
  expect(result.message).toContain(expected);
  expect(result.message).not.toContain("datos privados");
  expect(result.repair).toBeUndefined();
});
const publishableKey = "sb_publishable_example";
const jwtWithRole = (role: string) =>
  `eyJhbGciOiJIUzI1NiJ9.${btoa(JSON.stringify({ role })).replace(/=+$/, "")}.signature`;

describe("configuración de Supabase", () => {
  it("normaliza la URL y acepta tanto la clave pública actual como anon", () => {
    expect(readSyncProject(` ${url}/ `, ` ${publishableKey} `)).toEqual({
      url,
      publicKey: publishableKey,
    });
    const anonKey = jwtWithRole("anon");
    expect(readSyncProject(url, anonKey).publicKey).toBe(anonKey);
  });

  it("rechaza claves privadas y URLs que no son la base del proyecto", () => {
    expect(() => readSyncProject(url, "sb_secret_example")).toThrow(
      "clave pública",
    );
    expect(() => readSyncProject(url, jwtWithRole("service_role"))).toThrow(
      "clave pública",
    );
    expect(() => readSyncProject(`${url}/rest/v1`, publishableKey)).toThrow(
      "URL del proyecto",
    );
    expect(() =>
      readSyncProject("http://example.supabase.co", publishableKey),
    ).toThrow("URL del proyecto");
    expect(readSyncProject("http://127.0.0.1:54321", publishableKey).url).toBe(
      "http://127.0.0.1:54321",
    );
  });
});

it.each([
  [{ name: "AuthRetryableFetchError" }, "contactar con Supabase"],
  [{ code: "invalid_credentials" }, "rechazó el correo o la contraseña"],
  [{ status: 401 }, "URL y la clave pública"],
  [{ code: "PGRST202" }, "migraciones de Organify"],
  [{ code: "PT426" }, "Actualiza Organify"],
])("explica el error de conexión %j", (error, message) => {
  expect(syncConnectionMessage(error)).toContain(message);
});

it.each([false, true])(
  "restaura la sesión según la opción de recordarla (%s)",
  async (remember) => {
    const saved = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => saved.get(key) ?? null,
      setItem: (key: string, value: string) => saved.set(key, value),
      removeItem: (key: string) => saved.delete(key),
    });
    vi.stubGlobal("fetch", async (input: string | URL) => {
      const path = new URL(input).pathname;
      if (path === "/auth/v1/logout")
        return new Response(null, { status: 204 });
      if (path !== "/auth/v1/token")
        throw new Error(`Ruta inesperada: ${path}`);
      return Response.json({
        access_token: jwtWithRole("authenticated"),
        refresh_token: "refresh-token",
        expires_in: 3600,
        user: { id: "user", email: "test@example.com" },
      });
    });
    try {
      const project = readSyncProject(url, publishableKey);
      const { api, setRememberSession } = createAccountClient(project);
      await api.auth.getSession();
      setRememberSession(remember);
      const { error } = await api.auth.signInWithPassword({
        email: "test@example.com",
        password: "example-password",
      });
      expect(error).toBeNull();
      expect((await api.auth.getSession()).data.session?.user.id).toBe("user");
      expect(saved.size).toBe(remember ? 1 : 0);

      const reopened = createAccountClient(project).api;
      const { data } = await reopened.auth.getSession();
      expect(data.session?.user.id).toBe(remember ? "user" : undefined);

      expect((await api.auth.signOut({ scope: "local" })).error).toBeNull();
      expect(saved.size).toBe(0);
      expect((await reopened.auth.getSession()).data.session).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  },
);

it("conserva sesiones independientes y cerrar una cuenta mantiene la otra", async () => {
  const saved = new Map<string, string>();
  const clients: ReturnType<typeof createAccountClient>[] = [];
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => saved.set(key, value),
    removeItem: (key: string) => saved.delete(key),
  });
  vi.stubGlobal("fetch", async (input: string | URL, init?: RequestInit) => {
    if (new URL(input).pathname === "/auth/v1/logout")
      return new Response(null, { status: 204 });
    const body = JSON.parse(String(init?.body));
    return Response.json({
      access_token: jwtWithRole("authenticated"),
      refresh_token: "refresh-" + body.email,
      expires_in: 3600,
      user: { id: body.email, email: body.email },
    });
  });
  const clientFor = (email: string) => {
    const client = createAccountClient(
      { url, publicKey: publishableKey },
      email,
    );
    clients.push(client);
    return client;
  };
  try {
    for (const email of ["a@example.com", "b@example.com"]) {
      const { api, setRememberSession } = clientFor(email);
      await api.auth.getSession();
      setRememberSession(true);
      expect(
        (
          await api.auth.signInWithPassword({
            email,
            password: "example-password",
          })
        ).error,
      ).toBeNull();
    }
    const a = clientFor("a@example.com");
    const b = clientFor("b@example.com");
    expect((await a.api.auth.getSession()).data.session?.user.id).toBe(
      "a@example.com",
    );
    expect((await b.api.auth.getSession()).data.session?.user.id).toBe(
      "b@example.com",
    );
    expect((await a.api.auth.signOut({ scope: "local" })).error).toBeNull();
    expect((await a.api.auth.getSession()).data.session).toBeNull();
    expect((await b.api.auth.getSession()).data.session?.user.id).toBe(
      "b@example.com",
    );
    expect(saved.size).toBe(1);
    expect([...saved.values()].join("")).not.toContain("example-password");
  } finally {
    await Promise.all(clients.map(({ api }) => api.auth.dispose()));
    vi.unstubAllGlobals();
  }
});
