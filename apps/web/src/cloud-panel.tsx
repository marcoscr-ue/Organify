import { msg, locale } from "./i18n";
import { useEffect, useState, type FormEvent } from "react";
import { SettingsSwitch } from "./settings-switch";
import { Button } from "@/components/ui/button";
import {
  accountUsage,
  configureCloud,
  DEFAULT_CLOUD_LIMIT_MB,
  type CloudUsage,
  type HistoryUsage,
  type SyncEngine,
} from "@organify/sync";
import type { TaskRepositories } from "@organify/storage";
import {
  CloudSetup,
  CloudSQLHelp,
  UpgradeQuotas,
  CloudLimitUpgrade,
  BreakdownUpgrade,
  CompactionUpgrade,
  PurgeUpgrade,
  MoveUpgrade,
} from "./cloud-setup";
import { ModeSelect, QuotaManager, QuotaSummary } from "./cloud-quotas";
import { quotaMessages, quotaNotice, cloudSaveError } from "./sync-connection";
import {
  formatSize,
  sidebarScope,
  storageMeter,
  type useCloudUsage,
} from "./cloud-usage";
import { InterfaceIcon } from "./interface-icon";
import { CloudDevices } from "./cloud-devices";
import type { useSyncSettings, SyncStatus } from "./sync-settings";
import type { useSharedWorkspaces } from "./shared-workspaces";
import type { CloudScope, ViewPreferences } from "./view-preferences";
import type { WorkspaceSession } from "./workspace-connection";

type Measurement = ReturnType<typeof useCloudUsage>;
const time = (timestamp: number) =>
  new Date(timestamp).toLocaleString(locale, {
    dateStyle: "short",
    timeStyle: "medium",
  });

function Meter({
  usage,
  scope,
  compact = false,
}: {
  usage: CloudUsage;
  scope: CloudScope;
  compact?: boolean;
}) {
  const { project, bytes, limit, remaining, percent, level } = storageMeter(
    usage,
    scope,
  );
  const hard = project ? usage.projectHard : usage.accountHard;
  const title = project ? msg("Global cloud") : msg("My account");
  const fill =
    level === "critical"
      ? "bg-danger"
      : level === "warning"
        ? "bg-amber-500"
        : "bg-primary";
  const percentage =
    percent === null
      ? ""
      : percent > 0 && percent < 1
        ? "<1 %"
        : Math.floor(percent).toLocaleString(locale) + " %";
  return (
    <span
      className={`grid min-w-0 content-start gap-2 tabular-nums ${compact && usage.projectBytes !== null ? "min-h-[4.5rem]" : ""}`}
    >
      <span
        className={`flex flex-wrap items-center gap-1.5 font-semibold text-foreground ${compact && usage.projectBytes !== null ? "pr-8" : ""}`}
      >
        <InterfaceIcon name="cloud" className="size-4 text-accent-ink" />
        {title}
        {percentage && <span className="ml-auto">{percentage}</span>}
      </span>
      {percent !== null && (
        <span
          className={`block overflow-hidden rounded-full bg-control-line ${compact ? "h-1.5" : "h-2.5"}`}
          aria-hidden="true"
        >
          <span
            className={`block h-full rounded-full ${fill}`}
            style={{
              width: Math.min(100, percent) + "%",
              minWidth: bytes ? "2px" : 0,
            }}
          />
        </span>
      )}
      <span
        className={`${compact ? "grid" : "flex flex-wrap justify-between gap-x-2"} gap-y-0.5 text-xs text-muted`}
      >
        <span>
          {formatSize(bytes)}
          {limit ? msg(" of ") + formatSize(limit) : msg(" used")}
        </span>
        {remaining !== null && limit !== null ? (
          <span className="font-semibold text-foreground">
            {bytes > limit
              ? formatSize(bytes - limit) + msg(" over quota")
              : formatSize(remaining) + msg(" remaining")}
          </span>
        ) : (
          <span>
            {project ? msg("No global quota") : msg("No account quota")}
          </span>
        )}
      </span>
      {!compact && (
        <span className="text-xs text-muted">
          {project
            ? msg("Includes all accounts, tables and PostgreSQL indexes.")
            : msg("Includes Personal and workspaces you own.")}{" "}
          {project && !hard
            ? msg("Global limit awaiting activation.")
            : limit
              ? hard
                ? msg("Enforced limit.")
                : msg("Warnings only.")
              : null}
        </span>
      )}
      {!compact && level !== "normal" && (
        <span className="text-xs font-semibold">
          {hard
            ? bytes >= (limit ?? Infinity)
              ? msg("Limit reached. New uploads will stay pending.")
              : msg("Approaching upload limit.")
            : bytes >= (limit ?? Infinity)
              ? msg("Reference quota reached.")
              : msg("Approaching reference quota.")}
        </span>
      )}
    </span>
  );
}

export function CloudShortcut({
  cloud,
  preferences,
  configured,
  open,
}: {
  cloud: Measurement;
  preferences: ViewPreferences;
  configured: boolean;
  open: () => void;
}) {
  const label = configured ? msg("Cloud storage") : msg("Connect your cloud");
  const scope = cloud.usage
    ? sidebarScope(cloud.usage, preferences.cloudScope)
    : "account";
  const switchLabel =
    scope === "project"
      ? msg("Show my account usage")
      : msg("Show global cloud usage");
  return (
    <div className="relative">
      <button
        type="button"
        className="nav-link grid w-full px-2 text-xs"
        title={msg("Open Cloud and sync")}
        aria-haspopup="dialog"
        onClick={open}
      >
        {cloud.usage ? (
          <span aria-live="polite" aria-atomic="true">
            <Meter usage={cloud.usage} scope={scope} compact />
          </span>
        ) : (
          <span className="flex items-center gap-2 font-semibold text-accent-ink">
            <InterfaceIcon name="cloud" className="size-4 shrink-0" />
            {label}
            <InterfaceIcon
              name="chevron"
              className="ml-auto size-3 shrink-0 -rotate-90"
            />
          </span>
        )}
      </button>
      {cloud.usage?.projectBytes != null && (
        <button
          type="button"
          className="absolute top-0 right-0 grid size-8 place-items-center rounded-lg text-accent-ink hover:bg-tint focus-visible:outline-2 focus-visible:outline-primary"
          aria-label={switchLabel}
          title={switchLabel}
          onClick={() =>
            preferences.save({
              cloudScope: scope === "project" ? "account" : "project",
            })
          }
        >
          <InterfaceIcon name="chevron" className="size-4 -rotate-90" />
        </button>
      )}
    </div>
  );
}

export function CloudIntro({
  open,
  dismiss,
}: {
  open: () => void;
  dismiss: () => void;
}) {
  return (
    <aside className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl border border-line bg-paper p-4 sm:px-5">
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-tint text-accent-ink">
        <InterfaceIcon name="cloud" className="size-6" />
      </span>
      <div className="min-w-0 flex-1 basis-52">
        <h3 className="font-semibold">
          {msg("Take Organify to all your devices")}
        </h3>
        <p className="mt-1 text-sm text-muted">
          {msg(
            "Connect your own Supabase to sync data and share workspaces with end-to-end encryption.",
          )}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" onClick={open}>
          {msg("Set up my cloud")}
        </Button>
        <button type="button" className="nav-link text-xs" onClick={dismiss}>
          {msg("Don't show again")}
        </button>
      </div>
    </aside>
  );
}

function LimitsForm({
  session,
  usage,
  refresh,
}: {
  session: WorkspaceSession;
  usage: CloudUsage;
  refresh: () => void;
}) {
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<ReturnType<typeof cloudSaveError>>();
  const defaultMB = usage.defaultMB;
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    setSaving(true);
    setFeedback(undefined);
    try {
      await configureCloud(session.api, session.userId, {
        accountHard: values.get("accountMode") === "hard",
        projectMB: Number(values.get("project")),
        accountMB: Number(values.get("account")) || null,
        // The existing RPC still requires the legacy label. Preserve it.
        region: usage.region,
      });
      setFeedback({ message: msg("Settings saved.") });
      refresh();
    } catch (error) {
      setFeedback(cloudSaveError(error));
    } finally {
      setSaving(false);
    }
  }
  return (
    <details>
      <summary className="font-semibold text-accent-ink">
        {msg("Configure quotas")}
      </summary>
      <form
        key={JSON.stringify([
          usage.projectMB,
          defaultMB,
          usage.projectHard,
          usage.defaultHard,
        ])}
        onSubmit={save}
        onChange={() => setFeedback(undefined)}
        className="mt-3 grid gap-3"
      >
        <div className="grid min-w-0 gap-2">
          <label className="grid min-w-0 gap-1">
            {msg("Cloud storage limit (MB)")}
            <input
              name="project"
              className="field min-w-0"
              type="number"
              required
              min="1"
              max="2147483647"
              defaultValue={usage.projectMB ?? DEFAULT_CLOUD_LIMIT_MB}
            />
          </label>
          <p className="text-xs text-muted">
            {msg(
              "The global limit is always enforced. Organify pauses uploads that would exceed it. Usage includes the entire database and new changes.",
            )}
          </p>
          {(!usage.projectHard || feedback?.repair) && (
            <div className="grid gap-1 text-xs">
              <p>
                {msg(
                  "To enforce the limit for older clients too, run this migration in Supabase and click Refresh.",
                )}
              </p>
              <CloudLimitUpgrade />
            </div>
          )}
        </div>
        <div className="grid min-w-0 items-end gap-2 sm:grid-cols-2">
          <label className="grid min-w-0 gap-1">
            {msg("Default per account (MB)")}
            <input
              name="account"
              className="field min-w-0"
              type="number"
              min="1"
              max="2147483647"
              defaultValue={defaultMB ?? ""}
            />
          </label>
          <ModeSelect
            name="accountMode"
            label={msg("Default quota type")}
            hard={usage.defaultHard}
          />
        </div>
        <p className="text-xs text-muted">
          {msg(
            "Applies to accounts without overrides. Leave the per-account field blank to remove the default quota.",
          )}
        </p>
        <Button disabled={saving} className="justify-self-start" type="submit">
          {msg("Save")}
        </Button>
        {feedback && <p role="status">{feedback.message}</p>}
      </form>
    </details>
  );
}

const syncLabels = {
  ...quotaMessages,
  pending: msg("Connecting"),
  synced: msg("Up to date"),
  error: msg("Sync interrupted"),
  inactive: msg("Inactive"),
};

function SpaceRow({
  name,
  mb,
  hard,
  role,
  usage,
  engine,
  repositories,
  status,
}: {
  name: string;
  mb?: number | null;
  hard?: boolean;
  role: string;
  usage?: HistoryUsage;
  engine?: SyncEngine;
  repositories: TaskRepositories;
  status: SyncStatus;
}) {
  const [activity, setActivity] = useState<{ pending?: number; last?: number }>(
    {},
  );
  useEffect(() => {
    let active = true;
    async function read() {
      const pending = await repositories.sync
        .pendingCount()
        .catch(() => undefined);
      if (active) setActivity({ pending, last: engine?.lastSyncedAt });
    }
    void read();
    const timer = window.setInterval(read, 5000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [repositories, engine, status]);
  return (
    <li className="grid gap-1 rounded-xl border border-line p-3">
      <div className="flex flex-wrap justify-between gap-x-3 font-semibold">
        <span>{name}</span>
        {usage && !mb && <span>{formatSize(usage.bytes)}</span>}
      </div>
      {usage && mb && <QuotaSummary bytes={usage.bytes} mb={mb} hard={hard} />}
      <div className="text-xs text-muted">
        {role}
        {usage &&
          " · " +
            usage.operations.toLocaleString(locale) +
            (usage.operations === 1
              ? msg(" operation")
              : msg(" operations"))}{" "}
        · {quotaNotice(status) ?? syncLabels[status]}
      </div>
      <div className="text-xs text-muted">
        {msg("Pending uploads ·")} {activity.pending ?? "—"}
      </div>
      <div className="text-xs text-muted">
        {msg("Last sync ·")}{" "}
        {activity.last ? time(activity.last) : msg("Unconfirmed this session")}
      </div>
    </li>
  );
}

function Maintenance({ job, state }: Measurement["maintenance"]) {
  const { next, phase, analysis, saved, error } = state;
  const [approved, setApproved] = useState<typeof analysis>();
  if (!job) return null;
  return (
    <section className="grid gap-3 rounded-xl bg-panel p-4">
      <h4 className="font-semibold">{msg("History maintenance")}</h4>
      <p className="text-xs text-muted">
        {msg(
          "Analyze Personal and workspaces you own on this device. Compaction removes superseded versions and merges document edits. It keeps fields and deletion markers needed for sync. PostgreSQL can reuse space without shrinking the database.",
        )}
      </p>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={next !== undefined}
          disabled={!!phase}
          onChange={(e) => job.toggle(e.target.checked)}
        />
        {msg("Automatically compact weekly on this device")}
      </label>
      {next !== undefined && (
        <p className="text-xs text-muted">
          {msg("Next review from")} {time(next)}
          {msg(", with the app open and the account unlocked.")}
        </p>
      )}
      <div role="status" className="grid gap-1 text-xs tabular-nums">
        {phase === "analyzing" &&
          msg("Downloading and verifying encrypted history…")}
        {phase === "compacting" && msg("Compacting history…")}
        {analysis && (
          <>
            {analysis.removedProjects.map((name, i) => (
              <span key={i}>{name}</span>
            ))}
            {analysis.projects > 0 && (
              <label className="flex items-center gap-2 font-semibold">
                <input
                  type="checkbox"
                  checked={approved === analysis}
                  onChange={(e) =>
                    setApproved(e.target.checked ? analysis : undefined)
                  }
                />
                {msg("I confirm permanent removal of")} {analysis.projects}{" "}
                {analysis.projects === 1
                  ? msg("deleted project")
                  : msg("deleted projects")}{" "}
                {msg("and their deleted contents.")}
              </label>
            )}
            <span>
              {msg("History analyzed ·")} {formatSize(analysis.bytes)}
            </span>
            <span>
              {msg("After compaction ·")}{" "}
              {formatSize(analysis.bytes - analysis.savings)}
            </span>
            <strong>
              {analysis.savings
                ? msg("Recoverable space · ") + formatSize(analysis.savings)
                : msg("No recoverable space.")}
            </strong>
          </>
        )}
        {saved !== undefined &&
          (saved
            ? msg("Space freed in your quota · ") + formatSize(saved)
            : msg("History up to date. No recoverable space."))}
        {error && <span>{error}</span>}
      </div>
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          className="font-semibold text-accent-ink hover:underline"
          disabled={!!phase}
          onClick={job.analyze}
        >
          {msg("Analyze storage")}
        </button>
        {!!analysis?.savings && (
          <Button
            type="button"
            disabled={analysis.projects > 0 && approved !== analysis}
            onClick={() => {
              setApproved(undefined);
              void job.compact();
            }}
          >
            {msg("Free up space")}
          </Button>
        )}
      </div>
    </section>
  );
}

export function CloudPanel({
  cloud,
  sync,
  shared,
  personal,
  preferences,
  onAccount,
  onSpaces,
}: {
  cloud: Measurement;
  sync: ReturnType<typeof useSyncSettings>;
  shared: ReturnType<typeof useSharedWorkspaces>;
  personal: TaskRepositories;
  preferences: ViewPreferences;
  onAccount: () => void;
  onSpaces: () => void;
}) {
  const [section, setSection] = useState<
    "summary" | "limits" | "maintenance" | "devices"
  >("summary");
  const { usage, session, checkedAt, loading, error, refresh } = cloud;
  const tabs = [
    { id: "summary", label: msg("Overview"), icon: "cloud" },
    ...(usage
      ? ([{ id: "limits", label: msg("Quotas"), icon: "settings" }] as const)
      : []),
    ...(usage?.compaction || usage?.organifyBytes != null
      ? ([{ id: "maintenance", label: msg("History"), icon: "clock" }] as const)
      : []),
    ...(usage?.purge || (usage?.compaction && usage.projectBytes != null)
      ? ([{ id: "devices", label: msg("Devices"), icon: "list" }] as const)
      : []),
  ] as const;
  const selected = tabs.some((t) => t.id === section) ? section : "summary";
  const admin = usage?.projectBytes != null;
  return (
    <section className="grid min-w-0 gap-5 text-sm wrap-anywhere">
      {!session ? (
        <CloudSetup
          projectUrl={sync.projectUrl}
          signedIn={Boolean(sync.email)}
          onAccount={onAccount}
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <h4 className="font-semibold">{sync.email}</h4>
              <p className="text-xs text-muted">{sync.projectUrl}</p>
            </div>
            <button
              type="button"
              className="topbar-button px-3 text-xs"
              onClick={onAccount}
            >
              {msg("Manage connection")}
            </button>
          </div>
          {tabs.length > 1 && (
            <SettingsSwitch
              label={msg("Cloud management")}
              options={tabs}
              value={selected}
              change={setSection}
            />
          )}
          <div className="grid gap-3 rounded-xl border border-line p-4">
            {selected === "summary" && usage && (
              <div className={`grid gap-4 ${admin ? "md:grid-cols-2" : ""}`}>
                {admin && <Meter usage={usage} scope="project" />}
                <Meter usage={usage} scope="account" />
              </div>
            )}
            {selected === "summary" &&
              usage?.projectBytes != null &&
              (usage.organifyBytes != null ? (
                <div className="grid gap-1 border-t border-line pt-2 text-xs">
                  <h4 className="font-semibold">{msg("Cloud breakdown")}</h4>
                  <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 tabular-nums">
                    <dt>{msg("Organify · tables and indexes")}</dt>
                    <dd className="text-right">
                      {formatSize(usage.organifyBytes)}
                    </dd>
                    <dt>{msg("Rest of database")}</dt>
                    <dd className="text-right">
                      {formatSize(
                        Math.max(0, usage.projectBytes - usage.organifyBytes),
                      )}
                    </dd>
                  </dl>
                  <p className="text-muted">
                    {msg(
                      "Organify includes history for all accounts and workspaces. The rest includes PostgreSQL, Supabase services and other project data.",
                    )}
                  </p>
                </div>
              ) : (
                usage.projectHard && <BreakdownUpgrade />
              ))}
            {error === "unavailable" && (
              <p role="status">
                {msg("Could not check storage. Try again when online.")}
              </p>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-muted">
                {checkedAt
                  ? msg("Checked · ") + time(checkedAt)
                  : msg("End-to-end encryption")}
              </span>
              <button
                type="button"
                className="flex items-center gap-1 font-semibold text-accent-ink hover:underline"
                disabled={loading}
                onClick={refresh}
              >
                <InterfaceIcon name="reset" />
                {loading ? msg("Checking…") : msg("Refresh")}
              </button>
            </div>
          </div>
          {selected === "maintenance" &&
            (usage?.compaction === true ? (
              <Maintenance {...cloud.maintenance} />
            ) : (
              usage?.organifyBytes != null && <CompactionUpgrade />
            ))}
          {selected === "devices" &&
            (usage?.purge === true ? (
              <section
                key={session.userId}
                className="grid gap-2 rounded-xl bg-panel p-4"
              >
                <h4 className="font-semibold">
                  {msg("Devices and permanent purge")}
                </h4>
                <p className="text-xs text-muted">
                  {msg(
                    "Owners can include deleted projects in manual or weekly cleanup. Purging requires the safety period to pass and workspace devices to confirm.",
                  )}
                </p>
                {admin && <MoveUpgrade />}
                <CloudDevices
                  admin={admin}
                  session={session}
                  store={personal.sync}
                  engine={sync.activeEngine}
                  checkedAt={checkedAt}
                />
                {shared.spaces.map((space) => (
                  <CloudDevices
                    key={space.membershipId}
                    session={session}
                    workspace={space}
                    store={space.repositories.sync}
                    engine={space.engine}
                    checkedAt={checkedAt}
                  />
                ))}
              </section>
            ) : (
              usage?.compaction === true && admin && <PurgeUpgrade />
            ))}
          {error === "migration" && (
            <CloudSQLHelp missing userId={session.userId} />
          )}
          {selected === "limits" && (
            <div className="grid min-w-0 gap-4">
              <h4 className="font-semibold">
                {msg("Storage quotas and limits")}
              </h4>
              {usage &&
                (usage.projectBytes !== null ? (
                  usage.accountHard === undefined ? (
                    <UpgradeQuotas />
                  ) : (
                    <LimitsForm
                      session={session}
                      usage={usage}
                      refresh={refresh}
                    />
                  )
                ) : (
                  <CloudSQLHelp missing={false} userId={session.userId} />
                ))}
              {usage && usage.accountHard !== undefined && (
                <QuotaManager
                  key={session.userId + String(admin)}
                  session={session}
                  admin={admin}
                  accountMB={usage.accountMB}
                  checkedAt={checkedAt}
                  spaces={shared.spaces}
                  refresh={refresh}
                />
              )}
            </div>
          )}
          {selected === "summary" && (
            <div>
              <h4 className="font-semibold">
                {msg("Encrypted history by workspace")}
              </h4>
              {usage && (
                <p className="mt-1 text-xs text-muted">
                  {msg("Your account ·")}{" "}
                  {formatSize(accountUsage(usage).bytes)}{" "}
                  {msg(
                    "in Personal and workspaces you own. Each workspace counts toward its owner's quota. Deleting items preserves history.",
                  )}
                </p>
              )}
              <ul className="my-3 grid gap-2">
                <SpaceRow
                  name={msg("Personal")}
                  role={msg("Private")}
                  usage={usage?.personal}
                  mb={usage?.personalMB}
                  hard={usage?.personalHard}
                  status={sync.status}
                  repositories={personal}
                  engine={sync.activeEngine}
                />
                {shared.spaces.map((space) => {
                  const history = usage?.spaces.find(
                    (item) => item.membershipId === space.membershipId,
                  );
                  return (
                    <SpaceRow
                      key={space.membershipId}
                      name={space.name}
                      role={space.owner ? msg("Owner") : msg("Guest")}
                      status={shared.statuses[space.membershipId] ?? "pending"}
                      usage={history}
                      mb={history?.mb}
                      hard={history?.hard}
                      repositories={space.repositories}
                      engine={space.engine}
                    />
                  );
                })}
              </ul>
              {shared.error && (
                <p role="status" className="text-muted">
                  {shared.error}
                </p>
              )}
              <button
                type="button"
                className="font-semibold text-accent-ink hover:underline"
                onClick={onSpaces}
              >
                {msg("Manage workspaces and invitations")}
              </button>
            </div>
          )}
        </>
      )}
      {selected === "summary" && (
        <label className="flex items-start gap-2 border-t border-line pt-4">
          <input
            type="checkbox"
            className="mt-1"
            checked={!preferences.hideCloudUsage}
            onChange={(event) =>
              preferences.save({ hideCloudUsage: !event.target.checked })
            }
          />
          {msg("Show storage in sidebar")}
        </label>
      )}
      {selected === "summary" &&
        usage &&
        admin &&
        !preferences.hideCloudUsage && (
          <label className="grid gap-1">
            {msg("Sidebar summary")}
            <select
              className="field min-w-0"
              value={sidebarScope(usage, preferences.cloudScope)}
              onChange={(event) =>
                preferences.save({
                  cloudScope:
                    event.target.value === "account" ? "account" : "project",
                })
              }
            >
              <option value="project">{msg("Global cloud")}</option>
              <option value="account">{msg("My account")}</option>
            </select>
          </label>
        )}
    </section>
  );
}
