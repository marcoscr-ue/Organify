import { useEffect, useState } from "react";
import type { TaskRepositories } from "@organify/storage";
import type { SyncEngine } from "@organify/sync";
import type { Op } from "@organify/core";
import { devicePanel, type DevicePanel } from "./cloud-purge";
import { DeviceVersionsUpgrade } from "./cloud-setup";
import type {
  ConnectedWorkspace,
  WorkspaceSession,
} from "./workspace-connection";

const action =
  "font-semibold text-accent-ink hover:underline disabled:opacity-50";
type Change = { activate?: boolean; keep_days?: number; unlink?: string };

export function CloudDevices({
  admin,
  session,
  workspace,
  store,
  engine,
  checkedAt,
}: {
  admin?: boolean;
  session: WorkspaceSession;
  workspace?: ConnectedWorkspace;
  store: TaskRepositories["sync"];
  engine?: SyncEngine;
  checkedAt?: number;
}) {
  const [panel, setPanel] = useState<DevicePanel>();
  const [local, setLocal] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState<Change>();
  const [pending, setPending] = useState<Op[]>();
  const [reviewed, setReviewed] = useState("");
  const revisionIds = pending?.map((op) => op.id).join(",") ?? "";
  const [recovery, setRecovery] = useState<string[]>([]);
  const [revision, setRevision] = useState(0);
  const owner = !workspace || workspace.owner;
  const canActivate = panel?.compatible === true;
  const space = workspace?.id ?? null;
  const membership = workspace?.membershipId ?? null;
  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const data = await devicePanel(session, space, membership);
        const point = await store.checkpoint?.();
        const archive = await store.recovery?.();
        const queue = engine?.needsReview
          ? await store.pending(0xffffffff)
          : undefined;
        if (active) {
          setPanel(data);
          setLocal(point?.device ?? "");
          setRecovery(archive ?? []);
          setPending(queue);
        }
      } catch {
        if (active) setError("No se pudo consultar el registro.");
      }
    }
    void load();
    const timer = setInterval(() => {
      if (!document.hidden) void load();
    }, 30000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [session, space, membership, store, engine, checkedAt, revision]);
  async function save(change?: Change) {
    setBusy(true);
    setError("");
    try {
      if (change)
        setPanel(await devicePanel(session, space, membership, change));
      else if (engine && pending)
        await engine.recover(pending.map((op) => op.id));
      setConfirm(undefined);
      setRevision((n) => n + 1);
    } catch (reason) {
      if (
        reason &&
        typeof reason === "object" &&
        "message" in reason &&
        reason.message === "organify_incompatible_devices"
      ) {
        setConfirm(undefined);
        setRevision((n) => n + 1);
        setError(
          "Ha cambiado la compatibilidad de los dispositivos. La purga no se ha activado.",
        );
        return;
      }
      setError(
        "No se pudo completar la operación. Actualiza el registro y revisa los cambios pendientes.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="grid gap-2 border-t border-line py-3 text-xs">
      <div className="flex items-center justify-between gap-2">
        <strong>{workspace?.name ?? "Personal"}</strong>
        <button
          className={action}
          type="button"
          disabled={busy}
          onClick={() => {
            setError("");
            setRevision((n) => n + 1);
          }}
        >
          Actualizar registro
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {panel && (
        <>
          {panel.devices.map((d) => (
            <div
              key={d.id}
              className="flex flex-wrap items-center justify-between gap-2"
            >
              <div>
                <span className="font-medium">
                  {d.label ?? "Instalación anterior"} · {d.id.slice(-8)}{" "}
                  {local === d.id
                    ? "· Este dispositivo"
                    : d.mine
                      ? "· Tu cuenta"
                      : ""}
                </span>
                <p className="text-muted">
                  {d.version ? "Organify v" + d.version : "Versión desconocida"}
                  {!d.revoked && d.compatible === false && (
                    <strong className="text-foreground">
                      {d.version
                        ? " · Requiere actualización"
                        : " · Sin verificar"}
                    </strong>
                  )}
                </p>
                <p className="text-muted">
                  {d.revoked
                    ? "Desvinculado"
                    : d.current
                      ? "Al día"
                      : "Pendiente"}{" "}
                  ·{" "}
                  {d.seen
                    ? new Date(d.seen).toLocaleString("es-ES")
                    : "Sin confirmación"}
                </p>
              </div>
              {owner &&
                panel.compatible !== undefined &&
                local &&
                d.id !== local &&
                !d.revoked && (
                  <button
                    type="button"
                    disabled={busy}
                    className={action}
                    onClick={() => setConfirm({ unlink: d.id })}
                  >
                    Desvincular
                  </button>
                )}
            </div>
          ))}
          {owner && (
            <>
              <label className="flex flex-wrap items-center justify-between gap-2">
                Periodo de seguridad
                <select
                  className="field"
                  disabled={busy}
                  value={panel.days}
                  onChange={(e) =>
                    setConfirm({ keep_days: Number(e.target.value) })
                  }
                >
                  {[0, 7, 15, 30].map((n) => (
                    <option key={n} value={n}>
                      {n === 0 ? "Sin espera" : n + " días"}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                disabled={busy || (!panel.enabled && !canActivate)}
                className={action + " justify-self-start"}
                onClick={() =>
                  panel.enabled
                    ? void save({ activate: false })
                    : setConfirm({ activate: true })
                }
              >
                {panel.enabled
                  ? "Desactivar purga"
                  : "Activar purga definitiva"}
              </button>
              {!canActivate && (
                <div className="grid gap-1 text-muted">
                  {panel.compatible === undefined ? (
                    <>
                      <p>
                        Falta la migración de versiones en Supabase. Hasta que
                        se aplique, este cliente no puede activar ni ejecutar la
                        purga.
                      </p>
                      {admin && <DeviceVersionsUpgrade />}
                    </>
                  ) : (
                    <>
                      <p>
                        {panel.enabled
                          ? "Purga en pausa."
                          : "Activación bloqueada."}{" "}
                        Cada dispositivo vinculado debe comunicar una versión
                        estable de Organify igual o posterior a la 0.23.0. Abre
                        y sincroniza la aplicación actualizada en cada uno.
                      </p>
                      {!!panel.missingMembers && (
                        <p>
                          Miembros sin dispositivos registrados ·{" "}
                          {panel.missingMembers}
                        </p>
                      )}
                    </>
                  )}
                </div>
              )}
              {panel.enabled && canActivate && (
                <p className="text-muted">
                  {panel.ready
                    ? "Dispositivos al día. El análisis comprobará el plazo y los posibles conflictos."
                    : "Faltan confirmaciones. Cada miembro debe sincronizar al menos un dispositivo y todas las instalaciones registradas deben estar al día."}
                </p>
              )}
              {confirm && (
                <div className="grid gap-2 rounded-lg border border-line p-3">
                  <p>
                    {confirm.unlink
                      ? "Desvincular " +
                        confirm.unlink.slice(-8) +
                        " lo excluye de las confirmaciones. Al volver tendrá que revisar su cola y reconstruir la copia. No cierra su sesión."
                      : confirm.activate
                        ? "La próxima limpieza manual o semanal eliminará definitivamente los proyectos borrados que cumplan el plazo de " +
                          panel.days +
                          " días y las comprobaciones."
                        : "Cambiar el plazo a " +
                          confirm.keep_days +
                          " días afectará también a los proyectos ya borrados."}
                  </p>
                  {confirm.activate && (
                    <p>
                      Actualiza antes todos los dispositivos a la versión
                      0.23.0. Las versiones anteriores ya no podrán subir
                      cambios a este espacio, incluso si desactivas la purga.
                    </p>
                  )}
                  <div className="flex gap-4">
                    <button
                      className={action}
                      type="button"
                      disabled={
                        busy || (confirm.activate === true && !canActivate)
                      }
                      onClick={() => void save(confirm)}
                    >
                      Confirmar
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setConfirm(undefined)}
                    >
                      Cancelar
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
          {pending && (
            <div className="grid gap-2 rounded-lg border border-line p-3">
              <strong>
                Sincronización pausada · {pending.length} cambios pendientes
              </strong>
              <p>
                Revisa los cambios antes de reconstruir la copia desde la nube.
                Las ediciones de datos purgados quedarán archivadas solo en este
                dispositivo. Las demás volverán a sincronizarse.
              </p>
              {pending.length > 0 && (
                <details>
                  <summary className="cursor-pointer">
                    Revisar operaciones locales
                  </summary>
                  <ul className="my-2 max-h-44 overflow-auto">
                    {pending.map((op) => (
                      <li key={op.id}>
                        {op.entity === "project" ? "Proyecto" : "Elemento"} ·{" "}
                        {op.entityId.slice(-8)} ·{" "}
                        {op.kind === "delete"
                          ? "Borrado"
                          : op.field.startsWith("doc:")
                            ? "Edición de nota"
                            : op.field +
                              " · " +
                              JSON.stringify(op.value).slice(0, 120)}
                      </li>
                    ))}
                  </ul>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={reviewed === revisionIds}
                      onChange={(e) =>
                        setReviewed(e.target.checked ? revisionIds : "")
                      }
                    />
                    He revisado los cambios pendientes
                  </label>
                  <details>
                    <summary>Datos completos</summary>
                    <pre className="max-h-44 overflow-auto whitespace-pre-wrap">
                      {JSON.stringify(pending, null, 2)}
                    </pre>
                  </details>
                </details>
              )}
              <button
                type="button"
                className={action}
                disabled={
                  busy || (pending.length > 0 && reviewed !== revisionIds)
                }
                onClick={() => void save()}
              >
                Reconstruir y volver a vincular
              </button>
            </div>
          )}
          {recovery.map((value, i) => (
            <details key={i}>
              <summary>
                Cambios archivados en este dispositivo · {i + 1}
              </summary>
              <textarea
                readOnly
                className="field w-full"
                rows={6}
                value={value}
              />
            </details>
          ))}
        </>
      )}
    </div>
  );
}
