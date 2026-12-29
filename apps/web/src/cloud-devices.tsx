import { msg, locale } from "./i18n";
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
        if (active) setError(msg("Could not load the registry."));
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
        setError(msg("Device compatibility changed. Purging was not enabled."));
        return;
      }
      setError(
        msg(
          "Could not complete the operation. Refresh the registry and review pending changes.",
        ),
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="grid gap-2 border-t border-line py-3 text-xs">
      <div className="flex items-center justify-between gap-2">
        <strong>{workspace?.name ?? msg("Personal")}</strong>
        <button
          className={action}
          type="button"
          disabled={busy}
          onClick={() => {
            setError("");
            setRevision((n) => n + 1);
          }}
        >
          {msg("Refresh registry")}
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
                  {d.label ?? msg("Previous installation")} · {d.id.slice(-8)}{" "}
                  {local === d.id
                    ? msg("· This device")
                    : d.mine
                      ? msg("· Your account")
                      : ""}
                </span>
                <p className="text-muted">
                  {d.version
                    ? "Organify v" + d.version
                    : msg("Unknown version")}
                  {!d.revoked && d.compatible === false && (
                    <strong className="text-foreground">
                      {d.version
                        ? msg(" · Update required")
                        : msg(" · Unverified")}
                    </strong>
                  )}
                </p>
                <p className="text-muted">
                  {d.revoked
                    ? msg("Unlinked")
                    : d.current
                      ? msg("Up to date")
                      : msg("Pending")}{" "}
                  ·{" "}
                  {d.seen
                    ? new Date(d.seen).toLocaleString(locale)
                    : msg("Unconfirmed")}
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
                    {msg("Unlink")}
                  </button>
                )}
            </div>
          ))}
          {owner && (
            <>
              <label className="flex flex-wrap items-center justify-between gap-2">
                {msg("Safety period")}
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
                      {n === 0 ? msg("No waiting period") : n + msg(" days")}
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
                  ? msg("Disable purge")
                  : msg("Enable permanent purge")}
              </button>
              {!canActivate && (
                <div className="grid gap-1 text-muted">
                  {panel.compatible === undefined ? (
                    <>
                      <p>
                        {msg(
                          "The Supabase version migration is missing. This client cannot enable or run a purge until it's applied.",
                        )}
                      </p>
                      {admin && <DeviceVersionsUpgrade />}
                    </>
                  ) : (
                    <>
                      <p>
                        {panel.enabled
                          ? msg("Purge paused.")
                          : msg("Activation blocked.")}{" "}
                        {msg(
                          "Every linked device must report a stable Organify version of 0.23.0 or later. Open and sync the updated app on each device.",
                        )}
                      </p>
                      {!!panel.missingMembers && (
                        <p>
                          {msg("Members without registered devices ·")}{" "}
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
                    ? msg(
                        "Devices up to date. Analysis will check the waiting period and potential conflicts.",
                      )
                    : msg(
                        "Missing confirmations. Each member must sync at least one device and all registered installations must be up to date.",
                      )}
                </p>
              )}
              {confirm && (
                <div className="grid gap-2 rounded-lg border border-line p-3">
                  <p>
                    {confirm.unlink
                      ? msg("Unlinking ") +
                        confirm.unlink.slice(-8) +
                        msg(
                          " excludes it from confirmations. On return it must review its queue and rebuild its copy. It stays signed in.",
                        )
                      : confirm.activate
                        ? msg(
                            "The next manual or weekly cleanup will permanently remove deleted projects that pass all checks after ",
                          ) +
                          panel.days +
                          msg(" days.")
                        : msg("Changing the waiting period to ") +
                          confirm.keep_days +
                          msg(
                            " days will also affect projects already deleted.",
                          )}
                  </p>
                  {confirm.activate && (
                    <p>
                      {msg(
                        "Update all devices to 0.23.0 first. Older versions will no longer be able to upload changes to this workspace, even if you disable purging.",
                      )}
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
                      {msg("Confirm")}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setConfirm(undefined)}
                    >
                      {msg("Cancel")}
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
          {pending && (
            <div className="grid gap-2 rounded-lg border border-line p-3">
              <strong>
                {msg("Sync paused ·")} {pending.length} {msg("pending changes")}
              </strong>
              <p>
                {msg(
                  "Review changes before rebuilding from the cloud. Edits to purged data will be archived only on this device. Other edits will sync again.",
                )}
              </p>
              {pending.length > 0 && (
                <details>
                  <summary className="cursor-pointer">
                    {msg("Review local operations")}
                  </summary>
                  <ul className="my-2 max-h-44 overflow-auto">
                    {pending.map((op) => (
                      <li key={op.id}>
                        {op.entity === "project" ? msg("Project") : msg("Item")}{" "}
                        · {op.entityId.slice(-8)} ·{" "}
                        {op.kind === "delete"
                          ? msg("Deleted")
                          : op.field.startsWith("doc:")
                            ? msg("Note edit")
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
                    {msg("I have reviewed pending changes")}
                  </label>
                  <details>
                    <summary>{msg("Full data")}</summary>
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
                {msg("Rebuild and relink")}
              </button>
            </div>
          )}
          {recovery.map((value, i) => (
            <details key={i}>
              <summary>
                {msg("Changes archived on this device ·")} {i + 1}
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
