import { msg, locale } from "./i18n";
import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import {
  readQuotaDirectory,
  saveQuota,
  type Quota,
  type QuotaRow,
} from "@organify/sync";
import type {
  WorkspaceSession,
  ConnectedWorkspace,
} from "./workspace-connection";
import { formatSize } from "./cloud-usage";
import { InterfaceIcon } from "./interface-icon";

export function QuotaSummary({
  bytes,
  mb,
  hard,
}: {
  bytes: number;
  mb?: number | null;
  hard?: boolean;
}) {
  const percent = mb ? (bytes / (mb * 1e6)) * 100 : 0;
  const color =
    percent >= 95 ? "bg-danger" : percent >= 80 ? "bg-amber-500" : "bg-primary";
  return (
    <div className="grid gap-1 text-xs tabular-nums">
      <div className="flex flex-wrap justify-between gap-x-2 gap-y-1">
        <span>
          {formatSize(bytes)}
          {mb
            ? msg(" of ") + formatSize(mb * 1e6)
            : msg(" · No individual limit")}
        </span>
        {mb && (
          <span
            className={
              percent >= 95 ? "font-semibold text-danger" : "text-muted"
            }
          >
            {hard ? msg("Enforced limit") : msg("Warning")} ·{" "}
            {percent > 0 && percent < 1 ? "<1" : Math.floor(percent)} %
          </span>
        )}
      </div>
      {mb && (
        <span
          className="h-1 overflow-hidden rounded-full bg-control-line"
          aria-hidden="true"
        >
          <span
            className={"block h-full rounded-full " + color}
            style={{
              width: Math.min(100, percent) + "%",
              minWidth: bytes ? "2px" : 0,
            }}
          />
        </span>
      )}
    </div>
  );
}

export function ModeSelect({
  name,
  label,
  hard,
}: {
  name: string;
  label: string;
  hard?: boolean | null;
}) {
  return (
    <select
      name={name}
      aria-label={label}
      className="field min-w-0 w-full"
      defaultValue={hard ? "hard" : "soft"}
    >
      <option value="soft">{msg("Warn only")}</option>
      <option value="hard">{msg("Enforced limit")}</option>
    </select>
  );
}

function EditQuota({
  row,
  maximum,
  save,
  cancel,
}: {
  row: QuotaRow;
  maximum: number | null;
  save: (value: Quota | null) => Promise<void>;
  cancel: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const account = row.kind === "account";
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const values = new FormData(event.currentTarget);
    const action = (event.nativeEvent as SubmitEvent).submitter?.getAttribute(
      "value",
    );
    setBusy(true);
    setError("");
    try {
      await save(
        action === "reset"
          ? null
          : action === "unlimited"
            ? { mb: null, hard: false }
            : {
                mb: Number(values.get("amount")),
                hard: values.get("mode") === "hard",
              },
      );
    } catch (reason) {
      const code =
        reason && typeof reason === "object" && "code" in reason
          ? reason.code
          : "";
      setError(
        code === "42501"
          ? msg(
              "You no longer have permission to change this quota. Refresh the panel.",
            )
          : code === "22023"
            ? msg("Check your account quota before saving.")
            : msg("Could not save quota. Please try again."),
      );
      setBusy(false);
    }
  }
  return (
    <form className="mt-2 grid gap-3 rounded-xl bg-panel p-3" onSubmit={submit}>
      <div className="grid items-end gap-2 sm:grid-cols-2">
        <label className="grid min-w-0 gap-1">
          {msg("Quota (MB)")}
          <input
            className="field min-w-0"
            type="number"
            min="1"
            max={maximum ?? 2147483647}
            name="amount"
            required
            defaultValue={row.mb ?? ""}
          />
        </label>
        <ModeSelect name="mode" label={msg("Quota type")} hard={row.hard} />
      </div>
      {maximum && (
        <p className="text-xs text-muted">
          {msg("Maximum per workspace for your account ·")} {maximum} MB
        </p>
      )}
      <p className="text-xs text-muted">
        {msg(
          "An enforced limit pauses uploads that would exceed it. Changes are saved locally. Deleting items preserves history.",
        )}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy}>
          {msg("Save quota")}
        </Button>
        <button
          type="button"
          className="nav-link"
          disabled={busy}
          onClick={cancel}
        >
          {msg("Cancel")}
        </button>
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs font-semibold text-accent-ink">
        {(account || row.mb !== null) && (
          <button
            type="submit"
            formNoValidate
            name="action"
            value="reset"
            disabled={busy}
          >
            {account ? msg("Use default quota") : msg("Remove workspace quota")}
          </button>
        )}
        {account && (
          <button
            type="submit"
            formNoValidate
            name="action"
            value="unlimited"
            disabled={busy}
          >
            {msg("No account limit")}
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="text-danger">
          {error}
        </p>
      )}
    </form>
  );
}

export function QuotaManager({
  session,
  admin,
  accountMB,
  spaces,
  refresh,
  checkedAt,
}: {
  session: WorkspaceSession;
  admin: boolean;
  accountMB: number | null;
  spaces: ConnectedWorkspace[];
  refresh: () => void;
  checkedAt?: number;
}) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<QuotaRow[]>();
  const [view, setView] = useState<"accounts" | "spaces">(
    admin ? "accounts" : "spaces",
  );
  const [filter, setFilter] = useState("");
  const [edit, setEdit] = useState("");
  const [error, setError] = useState(false);
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    if (!open) return;
    let active = true;
    setError(false);
    void readQuotaDirectory(session.api, session.userId)
      .then((result) => {
        if (active) setRows(result);
      })
      .catch(() => {
        if (active) {
          setRows(undefined);
          setError(true);
        }
      });
    return () => {
      active = false;
    };
  }, [open, session, checkedAt]);

  const names = new Map(spaces.map((s) => [s.id, s.name]));
  const query = filter.trim().toLocaleLowerCase(locale);
  const filtered = rows
    ?.filter((row) => (row.kind === "account") === (view === "accounts"))
    .map((row) => {
      const name =
        row.kind === "account"
          ? row.email || row.id
          : row.kind === "personal"
            ? msg("Personal")
            : (names.get(row.id) ?? msg("Shared workspace"));
      const owner =
        admin && row.kind !== "account" ? row.email || row.owner : "";
      return { row, name, owner };
    })
    .filter(({ name, owner, row }) =>
      [name, owner, row.id].some((value) =>
        value.toLocaleLowerCase(locale).includes(query),
      ),
    );
  return (
    <div className="grid min-w-0 gap-3">
      <button
        className="flex items-center justify-between gap-2 rounded-xl border border-line p-3 text-left font-semibold text-accent-ink hover:bg-panel"
        type="button"
        aria-expanded={open}
        onClick={() => {
          if (open) {
            setRows(undefined);
            setEdit("");
            setSaved(false);
          }
          setOpen(!open);
        }}
      >
        {admin ? msg("Manage storage") : msg("Manage quotas for my workspaces")}
        <InterfaceIcon
          name="chevron"
          className={open ? "size-4 rotate-180" : "size-4"}
        />
      </button>
      {open && (
        <>
          {admin && (
            <div className="flex flex-wrap gap-2">
              {(["accounts", "spaces"] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  className="nav-link"
                  aria-pressed={tab === view}
                  onClick={() => {
                    setView(tab);
                    setEdit("");
                    setSaved(false);
                    setFilter("");
                  }}
                >
                  {tab === "accounts" ? msg("Accounts") : msg("Workspaces")}
                </button>
              ))}
            </div>
          )}
          <p className="text-xs text-muted">
            {view === "accounts"
              ? msg(
                  "Each account includes Personal and all workspaces it owns. An individual quota overrides the default.",
                )
              : admin
                ? msg(
                    "For other workspaces you'll see the ID and owner. Only admins can change quotas you set here.",
                  )
                : msg(
                    "Each workspace shares your account quota. Admin limits are protected.",
                  )}
          </p>
          {error ? (
            <p role="alert">
              {msg("Could not check quotas. Click Refresh to try again.")}
            </p>
          ) : !filtered ? (
            <p role="status">{msg("Checking quotas…")}</p>
          ) : (
            <>
              <input
                className="field min-w-0 w-full"
                type="search"
                aria-label={msg("Filter quotas")}
                placeholder={
                  admin
                    ? msg("Search by email, name or ID")
                    : msg("Search workspaces")
                }
                value={filter}
                onChange={(event) => {
                  setFilter(event.target.value);
                  setEdit("");
                }}
              />
              {saved && (
                <p role="status" className="text-xs text-success">
                  {msg("Quota saved.")}
                </p>
              )}
              {!filtered.length && (
                <p className="text-muted">{msg("No results.")}</p>
              )}
              <ul className="grid gap-2">
                {filtered.map(({ row, name, owner }) => {
                  const key = row.kind + row.id;
                  const locked = !admin && row.managed;
                  return (
                    <li
                      key={key}
                      className="grid min-w-0 gap-2 rounded-xl border border-line p-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="font-semibold">{name}</div>
                          {owner && (
                            <div className="text-xs text-muted">{owner}</div>
                          )}
                          {row.kind === "workspace" && (
                            <div className="select-text text-xs text-muted">
                              ID · {row.id}
                            </div>
                          )}
                        </div>
                        {!locked && edit !== key && (
                          <button
                            className="flex items-center gap-1 py-1 text-xs font-semibold text-accent-ink hover:underline"
                            type="button"
                            title={msg(
                              "Edit quota for {0} {1}",
                              name,
                              owner,
                            ).trim()}
                            onClick={() => {
                              setEdit(key);
                              setSaved(false);
                            }}
                          >
                            <InterfaceIcon name="edit" />
                            {msg("Edit")}
                          </button>
                        )}
                      </div>
                      <QuotaSummary
                        bytes={row.bytes}
                        mb={row.mb}
                        hard={row.hard}
                      />
                      <div className="text-xs text-muted">
                        {row.inherited
                          ? msg("Default")
                          : row.kind === "account"
                            ? msg("Custom")
                            : row.managed
                              ? msg("Set by admin")
                              : row.mb
                                ? msg("Set by owner")
                                : ""}
                      </div>
                      {edit === key && !locked && (
                        <EditQuota
                          row={row}
                          maximum={admin ? null : accountMB}
                          cancel={() => setEdit("")}
                          save={async (value) => {
                            await saveQuota(
                              session.api,
                              session.userId,
                              row,
                              value,
                            );
                            setEdit("");
                            setSaved(true);
                            refresh();
                          }}
                        />
                      )}
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </>
      )}
    </div>
  );
}
