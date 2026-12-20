import { createOpCodec } from "@organify/crypto";
import type {
  MoveBatch,
  MoveRequest,
  TaskRepositories,
} from "@organify/storage";
import { SYNC_PROTOCOL, quotaError, type SyncEngine } from "@organify/sync";
import type { WorkspaceSession } from "./workspace-connection";
import { quotaMessages, syncConnectionMessage } from "./sync-connection";

export interface MoveSpace {
  id: string;
  name: string;
  membershipId?: string;
  engine: Pick<SyncEngine, "sync" | "syncFresh">;
  repositories: TaskRepositories;
  key: Uint8Array;
}

async function seal(
  space: MoveSpace,
  user: string,
  { ops, ...checkpoint }: MoveBatch,
) {
  const codec = createOpCodec(
    space.membershipId ? "workspace:" + space.id : user,
    space.key,
  );
  const batch = await Promise.all(
    ops.map(async (op) => ({
      opId: op.id,
      deviceId: op.deviceId,
      ciphertext: await codec.seal(op),
    })),
  );
  return {
    ...checkpoint,
    space: space.membershipId ? space.id : null,
    membership: space.membershipId ?? null,
    batch,
  };
}

export async function commitMove(
  session: WorkspaceSession,
  source: MoveSpace,
  target: MoveSpace,
  request: MoveRequest,
  active: () => boolean = () => true,
) {
  if (
    source.id === target.id ||
    request.destination !== target.id ||
    request.membership !== target.membershipId
  )
    throw new Error("El destino o tu acceso al espacio ha cambiado.");
  const transfer = source.repositories.transfer;
  const refresh = () =>
    Promise.all([source.engine.syncFresh(), target.engine.syncFresh()]);
  await refresh();
  const prepared = await transfer.prepareMove(request);
  if (prepared) {
    const incoming = await target.repositories.transfer.prepareIncoming(
      request,
      prepared.data,
    );
    const [from, to] = await Promise.all([
      seal(source, session.userId, prepared.batch),
      seal(target, session.userId, incoming),
    ]);
    if (!active()) return;
    const { error } = await session.api
      .rpc("organify_move_task", {
        expected_user: session.userId,
        source: from,
        destination: to,
      })
      .setHeader("x-organify-sync-protocol", String(SYNC_PROTOCOL));
    if (error) throw error;
    await refresh();
    if (await transfer.prepareMove(request))
      throw new Error("Falta descargar la confirmación del traslado.");
  }
  await transfer.forgetMove(request);
}

export function moveError(error: unknown) {
  const quota = quotaError(error);
  if (quota) return quotaMessages[quota];
  const code =
    error && typeof error === "object" && "code" in error
      ? error.code
      : undefined;
  if (code === "PT409")
    return "El historial ha cambiado. Sincroniza y vuelve a intentarlo.";
  if (code === "42501") return "Ya no tienes acceso a uno de los espacios.";
  if (code === "PGRST202")
    return "Falta la migración de traslados en Supabase. Actualiza el servidor para mover tareas.";
  return syncConnectionMessage(error);
}
