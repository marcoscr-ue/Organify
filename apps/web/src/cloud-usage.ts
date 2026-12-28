import { locale } from "./i18n";
import { useCallback, useEffect, useState } from "react";
import { useMaintenance } from "./cloud-maintenance";
import { accountUsage, readCloudUsage, type CloudUsage } from "@organify/sync";
import type { WorkspaceSession } from "./workspace-connection";
import type { CloudScope } from "./view-preferences";

export function formatSize(bytes: number) {
  const unit = bytes >= 1e9 ? 3 : bytes >= 1e6 ? 2 : bytes >= 1e3 ? 1 : 0;
  return (
    (bytes / 1000 ** unit).toLocaleString(locale, {
      maximumFractionDigits: 2,
    }) +
    " " +
    ["B", "kB", "MB", "GB"][unit]
  );
}

export function sidebarScope(
  usage: CloudUsage,
  preferred?: CloudScope,
): CloudScope {
  if (usage.projectBytes === null) return "account";
  return (
    preferred ??
    (usage.projectMB === null && usage.accountMB !== null
      ? "account"
      : "project")
  );
}

export function storageMeter(usage: CloudUsage, scope: CloudScope = "project") {
  const projectBytes = scope === "project" ? usage.projectBytes : null;
  const project = projectBytes !== null;
  const bytes = projectBytes ?? accountUsage(usage).bytes;
  const limitMB = project ? usage.projectMB : usage.accountMB;
  const limit = limitMB ? limitMB * 1e6 : null;
  const remaining = limit === null ? null : Math.max(0, limit - bytes);
  const percent = limit ? (bytes / limit) * 100 : null;
  const level =
    percent !== null && percent >= 95
      ? "critical"
      : percent !== null && percent >= 80
        ? "warning"
        : "normal";
  return { project, bytes, limit, remaining, percent, level };
}

type Measurement = {
  session: WorkspaceSession;
  usage?: CloudUsage;
  checkedAt?: number;
  error?: "migration" | "unavailable";
  loading: boolean;
};

export function useCloudUsage(session?: WorkspaceSession) {
  const [result, setResult] = useState<Measurement>();
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!session) {
      setResult(undefined);
      return;
    }
    let active = true;
    let pending = false;
    const load = async () => {
      if (pending) return;
      pending = true;
      setResult((old) =>
        old?.session === session
          ? { ...old, loading: true }
          : { session, loading: true },
      );
      try {
        const usage = await readCloudUsage(session.api, session.userId);
        if (active)
          setResult({ session, usage, checkedAt: Date.now(), loading: false });
      } catch (error) {
        const code =
          error && typeof error === "object" && "code" in error
            ? error.code
            : "";
        const missing =
          code === "PGRST202" || code === "42883" || code === "42P01";
        if (active)
          setResult({
            session,
            loading: false,
            error: missing ? "migration" : "unavailable",
          });
      } finally {
        pending = false;
      }
    };
    void load();
    const update = () => {
      if (!document.hidden) void load();
    };
    const timer = window.setInterval(update, 300_000);
    window.addEventListener("online", update);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("online", update);
    };
  }, [session, revision]);
  const current = result?.session === session ? result : undefined;
  const refresh = useCallback(() => setRevision((n) => n + 1), []);
  const maintenance = useMaintenance(
    session,
    current?.usage?.compaction === true ? current.checkedAt : undefined,
    refresh,
    current?.usage?.purge === true,
  );
  return {
    ...current,
    session,
    refresh,
    maintenance,
  };
}
