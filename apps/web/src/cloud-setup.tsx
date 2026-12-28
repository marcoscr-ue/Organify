import { msg } from "./i18n";
import { SettingsSwitch } from "./settings-switch";
import { InterfaceIcon } from "./interface-icon";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import syncSQL from "../../../supabase/migrations/202611150001_sync.sql?raw";
import protocolSQL from "../../../supabase/migrations/202611160001_sync_protocol.sql?raw";
import workspacesSQL from "../../../supabase/migrations/202611250001_shared_workspaces.sql?raw";
import usageSQL from "../../../supabase/migrations/202612130001_cloud_usage.sql?raw";
import quotasSQL from "../../../supabase/migrations/202612130002_cloud_quotas.sql?raw";
import saveSQL from "../../../supabase/migrations/202612130003_cloud_settings_save.sql?raw";
import limitSQL from "../../../supabase/migrations/202612130004_cloud_limit.sql?raw";
import breakdownSQL from "../../../supabase/migrations/202612130005_cloud_breakdown.sql?raw";
import compactionSQL from "../../../supabase/migrations/202612130006_cloud_compaction.sql?raw";
import purgeSQL from "../../../supabase/migrations/202612130007_device_purge.sql?raw";
import versionsSQL from "../../../supabase/migrations/202612130008_device_versions.sql?raw";
import moveSQL from "../../../supabase/migrations/202612160001_task_move.sql?raw";

const versionsUpgradeSQL = [versionsSQL, moveSQL].join("\n\n");
const deviceSQL = [purgeSQL, versionsUpgradeSQL].join("\n\n");
const maintenanceSQL = [compactionSQL, deviceSQL].join("\n\n");
const breakdownUpgradeSQL = [breakdownSQL, maintenanceSQL].join("\n\n");
const limitUpgradeSQL = [limitSQL, breakdownUpgradeSQL].join("\n\n");
const quotaUpgradeSQL = [quotasSQL, saveSQL, limitUpgradeSQL].join("\n\n");
const cloudSQL = [usageSQL, quotaUpgradeSQL].join("\n\n");
const setupSQL = [syncSQL, protocolSQL, workspacesSQL, cloudSQL].join("\n\n");

export function UpgradeQuotas() {
  return (
    <div className="grid gap-2 rounded-xl bg-panel p-3">
      <h4 className="font-semibold">{msg("Enable custom quotas")}</h4>
      <p>
        {msg(
          "Statistics are ready. Run the quota script in the Supabase SQL editor and click Refresh. The global limit will be enforced at its current value or 500 MB if blank.",
        )}
      </p>
      <CopySQL label={msg("Copy quota migration")} sql={quotaUpgradeSQL} />
    </div>
  );
}

export function CloudLimitUpgrade() {
  return (
    <CopySQL label={msg("Copy global limit migration")} sql={limitUpgradeSQL} />
  );
}

export function BreakdownUpgrade() {
  return (
    <details className="text-xs">
      <summary className="cursor-pointer font-semibold text-accent-ink">
        {msg("Enable cloud breakdown")}
      </summary>
      <p className="my-2 text-muted">
        {msg(
          "Run this migration in the Supabase SQL editor and click Refresh. All quotas will be kept.",
        )}
      </p>
      <CopySQL
        label={msg("Copy breakdown migration")}
        sql={breakdownUpgradeSQL}
      />
    </details>
  );
}

export function CompactionUpgrade() {
  return (
    <details>
      <summary className="cursor-pointer font-semibold text-accent-ink">
        {msg("Enable history maintenance")}
      </summary>
      <p className="my-2 text-muted">
        {msg(
          "Run this migration in the Supabase SQL editor and click Refresh. Automatic compaction is enabled separately.",
        )}
      </p>
      <CopySQL label={msg("Copy compaction migration")} sql={maintenanceSQL} />
    </details>
  );
}

export function PurgeUpgrade() {
  return (
    <details>
      <summary className="cursor-pointer font-semibold text-accent-ink">
        {msg("Enable device registry and purge")}
      </summary>
      <p className="my-2">
        {msg(
          "Run this migration once in Supabase and click Refresh. Each owner decides whether to enable purging.",
        )}
      </p>
      <CopySQL label={msg("Copy device migration")} sql={deviceSQL} />
    </details>
  );
}

export function DeviceVersionsUpgrade() {
  return (
    <CopySQL label={msg("Copy version migration")} sql={versionsUpgradeSQL} />
  );
}

export function MoveUpgrade() {
  return (
    <details className="text-xs">
      <summary className="cursor-pointer font-semibold text-accent-ink">
        {msg("Moves between workspaces")}
      </summary>
      <p className="my-2">
        {msg(
          "If you already have the version registry and see a migration warning when moving tasks, run this SQL in Supabase. Purging is optional.",
        )}
      </p>
      <CopySQL label={msg("Copy move migration")} sql={moveSQL} />
    </details>
  );
}

function CopySQL({ label, sql }: { label: string; sql: string }) {
  const [state, setState] = useState<"copied" | "manual">();
  return (
    <div className="grid min-w-0 gap-2">
      <button
        className="justify-self-start text-left font-semibold text-accent-ink hover:underline"
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(sql);
            setState("copied");
          } catch {
            setState("manual");
          }
        }}
      >
        {label}
      </button>
      {state === "copied" && (
        <span role="status" className="text-xs text-success">
          {msg("SQL copied. Run it in your project's SQL editor.")}
        </span>
      )}
      {state === "manual" && (
        <textarea
          className="field min-w-0"
          aria-label={label}
          readOnly
          onFocus={(e) => e.target.select()}
          value={sql}
        />
      )}
    </div>
  );
}

export function CloudSetup({
  projectUrl,
  signedIn,
  onAccount,
}: {
  projectUrl?: string;
  signedIn: boolean;
  onAccount: () => void;
}) {
  const [path, setPath] = useState<"existing" | "new">("existing");
  return (
    <div className="grid gap-4">
      <div className="rounded-xl border border-line bg-panel p-4">
        <span className="mb-2 grid size-9 place-items-center rounded-lg bg-paper text-accent-ink">
          <InterfaceIcon name="cloud" className="size-5" />
        </span>
        <h4 className="font-semibold">
          {projectUrl
            ? msg("Continue with your account")
            : msg("Connect your own Supabase")}
        </h4>
        <p className="mt-1 text-muted">
          {projectUrl ??
            msg(
              "Sync your devices and share workspaces with end-to-end encryption. You can also keep working on this device alone.",
            )}
        </p>
      </div>
      {!projectUrl && (
        <>
          <SettingsSwitch
            label={msg("Supabase setup")}
            value={path}
            change={setPath}
            options={[
              {
                id: "existing",
                label: msg("I have a project or invitation"),
                icon: "cloud",
              },
              { id: "new", label: msg("Create a project"), icon: "plus" },
            ]}
          />
          {path === "new" ? (
            <div className="grid gap-2 rounded-lg border border-line p-3">
              <h4 className="font-semibold">{msg("1. Prepare Supabase")}</h4>
              <p>
                {msg(
                  "Create an empty project at supabase.com. Open SQL Editor and run this script once. It includes sync, shared workspaces and statistics.",
                )}
              </p>
              <CopySQL
                label={msg("Copy SQL for a new project")}
                sql={setupSQL}
              />
              <p>
                {msg(
                  "In Authentication → Users, create an account with confirmed email for each person.",
                )}
              </p>
            </div>
          ) : (
            <p>
              {msg(
                "Use a project configured for Organify. If invited, ask the admin for the URL, public key and an account in the same project. Once signed in, open Add workspace → Accept invitation.",
              )}
            </p>
          )}
          <div>
            <h4 className="font-semibold">
              {path === "new" ? "2. " : ""}
              {msg("Link your project")}
            </h4>
            <p className="mt-1 text-muted">
              {msg(
                "In Account, enter the Supabase project URL and public key (publishable or anon). Never use a secret key.",
              )}
            </p>
          </div>
        </>
      )}
      <div>
        <h4 className="font-semibold">
          {!projectUrl && path === "new" ? "3. " : ""}
          {signedIn
            ? msg("Unlock your data")
            : msg("Sign in and enable encryption")}
        </h4>
        <p className="mt-1 text-muted">
          {msg(
            "On the first device, select initial setup. Choose a phrase different from your password and store the recovery key safely. Use that phrase or key on other devices.",
          )}
        </p>
        <p className="mt-2 text-muted">
          {msg(
            "Your local Personal data will sync to the first account you connect.",
          )}
        </p>
      </div>
      <Button
        type="button"
        className="h-auto min-h-9 justify-self-start"
        onClick={onAccount}
      >
        {!projectUrl
          ? msg("Set up Supabase")
          : signedIn
            ? msg("Unlock account")
            : msg("Sign in")}
      </Button>
    </div>
  );
}

export function CloudSQLHelp({
  missing,
  userId,
}: {
  missing: boolean;
  userId: string;
}) {
  if (missing)
    return (
      <div className="grid gap-2 rounded-xl bg-panel p-3">
        <p>
          {msg(
            "The 0.22.0 statistics migration is missing. Sync can continue.",
          )}
        </p>
        <p>
          {msg(
            "If you manage this project, apply earlier migrations first, including shared workspaces. Then run this SQL once.",
          )}
        </p>
        <CopySQL label={msg("Copy statistics migration")} sql={cloudSQL} />
      </div>
    );
  if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(userId)) return null;
  return (
    <details>
      <summary className="font-semibold text-accent-ink">
        {msg("Do you manage this project?")}
      </summary>
      <p className="my-2">
        {msg(
          "To view global usage and adjust quotas, run this SQL in your project's editor. It grants storage administration rights to your current account. Then click Refresh.",
        )}
      </p>
      <CopySQL
        label={msg("Copy SQL to enable administration")}
        sql={`insert into public.organify_cloud_admins (user_id) values ('${userId}') on conflict do nothing;`}
      />
    </details>
  );
}
