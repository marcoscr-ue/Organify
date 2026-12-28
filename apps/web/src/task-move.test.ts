import "./test-spanish";
import { snapshot, testRepo } from "../../../packages/storage/test/fixtures";
import { afterEach, expect, it, vi } from "vitest";
import { createWorkspaceSecret, createOpCodec } from "@organify/crypto";
import {
  MemoryAdapter,
  SyncEngine,
  createSyncClient,
  type Change,
} from "@organify/sync";
import type { MoveRequest, TaskRepositories } from "@organify/storage";
import { commitMove, moveError, type MoveSpace } from "./task-move";

function pending(store: TaskRepositories) {
  return new Promise<MoveRequest[]>((resolve, reject) => {
    const stop = store.transfer.pendingMoves((requests) => {
      stop();
      resolve(requests);
    }, reject);
  });
}

async function fixture() {
  const history = () =>
    Object.assign(new MemoryAdapter(), {
      register: async () => ({ generation: 0, revoked: false }),
    });
  const personal = history(),
    shared = history();
  const key = await createWorkspaceSecret(),
    other = await createWorkspaceSecret();
  const api = createSyncClient("https://example.supabase.co", "test");
  const session = { userId: "owner", api, key };
  function space(team: boolean, db?: string): MoveSpace {
    const repositories = testRepo(team ? "team" : undefined, db);
    const secret = team ? other : key;
    const codec = createOpCodec(
      team ? "workspace:team" : session.userId,
      secret,
    );
    const engine = new SyncEngine(
      repositories.sync,
      team ? shared : personal,
      codec,
    );
    return {
      engine,
      repositories,
      key: secret,
      name: team ? "Equipo" : "Personal",
      id: team ? "team" : "personal",
      membershipId: team ? "member" : undefined,
    };
  }
  const database = crypto.randomUUID();
  const source = space(false, database);
  const target = space(true);
  const id = await source.repositories.items.create({ title: "Privado" });
  await source.engine.sync();
  const request = await source.repositories.transfer.requestMove(
    id,
    "team",
    "member",
  );
  const rpc = vi.fn(async (url: string, init: RequestInit) => {
    expect(url).toContain("organify_move_task");
    expect(String(init.body)).not.toContain("Privado");
    const body = JSON.parse(String(init.body)) as {
      source: { batch: Change[] };
      destination: { batch: Change[]; membership: string };
    };
    expect(body.destination.membership).toBe("member");
    await shared.push(body.destination.batch);
    await personal.push(body.source.batch);
    return new Response(null, { status: 204 });
  });
  vi.stubGlobal("fetch", rpc);
  return {
    session,
    source,
    target,
    request,
    space,
    rpc,
    database,
    personal,
    shared,
  };
}

afterEach(() => vi.unstubAllGlobals());

it("una cuota agotada conserva la tarea remota y la solicitud se puede reanudar al abrir la base", async () => {
  const { session, source, target, request, space, rpc, database } =
    await fixture();
  rpc.mockResolvedValueOnce(
    Response.json(
      { code: "PT413", message: "organify_quota_space" },
      { status: 413 },
    ),
  );
  await expect(
    commitMove(session, source, target, request),
  ).rejects.toMatchObject({ code: "PT413" });
  const restarted = space(false, database);
  expect(await pending(restarted.repositories)).toEqual([request]);
  const peer = space(false),
    other = space(true);
  await peer.engine.sync();
  await other.engine.sync();
  expect((await snapshot(peer.repositories)).items[0].title).toBe("Privado");
  expect((await snapshot(other.repositories)).items).toHaveLength(0);
  await commitMove(session, restarted, target, request);
  await peer.engine.sync();
  await other.engine.sync();
  expect((await snapshot(peer.repositories)).items).toHaveLength(0);
  expect((await snapshot(other.repositories)).items).toMatchObject([
    { title: "Privado", id: request.copy },
  ]);
  expect(await pending(restarted.repositories)).toEqual([]);
});

it("recupera la confirmación si se perdió la respuesta sin reenviar la copia", async () => {
  const { session, source, target, request, rpc } = await fixture();
  const commit = rpc.getMockImplementation()!;
  rpc.mockImplementationOnce(async (url, init) => {
    await commit(url, init);
    throw new TypeError("sin conexión");
  });
  await expect(
    commitMove(session, source, target, request),
  ).rejects.toBeDefined();
  await commitMove(session, source, target, request);
  expect(rpc).toHaveBeenCalledTimes(1);
  expect((await snapshot(target.repositories)).items).toHaveLength(1);
  expect((await snapshot(source.repositories)).items).toHaveLength(0);
});

it("rechaza el traslado si cambió el contenido remoto o el alta del destino", async () => {
  const { session, source, target, request, space, rpc } = await fixture();
  await expect(
    commitMove(session, source, { ...target, membershipId: "nuevo" }, request),
  ).rejects.toThrow("acceso");
  const peer = space(false);
  await peer.engine.sync();
  await peer.repositories.items.update(request.task, {
    title: "Nueva versión",
  });
  await peer.engine.sync();
  await expect(commitMove(session, source, target, request)).rejects.toThrow(
    "ha cambiado",
  );
  expect(rpc).not.toHaveBeenCalled();
  expect((await snapshot(source.repositories)).items[0].title).toBe(
    "Nueva versión",
  );
});

it("sin conexión y sin la migración conserva el origen y nunca recurre al borrado independiente", async () => {
  const { session, source, target, request, rpc, shared } = await fixture();
  shared.online = false;
  await expect(commitMove(session, source, target, request)).rejects.toThrow(
    "Sin conexión",
  );
  shared.online = true;
  rpc.mockResolvedValueOnce(
    Response.json({ code: "PGRST202" }, { status: 404 }),
  );
  await expect(
    commitMove(session, source, target, request).catch(moveError),
  ).resolves.toContain("migración");
  expect((await snapshot(source.repositories)).items).toHaveLength(1);
  expect((await snapshot(target.repositories)).items).toHaveLength(0);
  await source.repositories.transfer.forgetMove(request);
  expect(await pending(source.repositories)).toEqual([]);
});
