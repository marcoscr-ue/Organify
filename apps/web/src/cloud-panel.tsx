import { useEffect, useState, type FormEvent } from "react";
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
import type { useSyncSettings, SyncStatus } from "./sync-settings";
import type { useSharedWorkspaces } from "./shared-workspaces";
import type { CloudScope, ViewPreferences } from "./view-preferences";
import type { WorkspaceSession } from "./workspace-connection";

type Measurement = ReturnType<typeof useCloudUsage>;
const time = (timestamp: number) =>
  new Date(timestamp).toLocaleString("es-ES", {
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
  const title = project ? "Nube global" : "Mi cuenta";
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
        : Math.floor(percent).toLocaleString("es-ES") + " %";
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
          {limit ? " de " + formatSize(limit) : " usados"}
        </span>
        {remaining !== null && limit !== null ? (
          <span className="font-semibold text-foreground">
            {bytes > limit
              ? formatSize(bytes - limit) + " por encima de la cuota"
              : formatSize(remaining) + " restantes"}
          </span>
        ) : (
          <span>{project ? "Sin cuota global" : "Sin cuota de cuenta"}</span>
        )}
      </span>
      {!compact && (
        <span className="text-xs text-muted">
          {project
            ? "Incluye todas las cuentas, tablas e índices de PostgreSQL."
            : "Incluye Personal y los espacios de tu propiedad."}{" "}
          {project && !hard
            ? "El límite global está pendiente de activación."
            : limit
              ? hard
                ? "Límite real."
                : "Solo avisos."
              : null}
        </span>
      )}
      {!compact && level !== "normal" && (
        <span className="text-xs font-semibold">
          {hard
            ? bytes >= (limit ?? Infinity)
              ? "Límite alcanzado. Las nuevas subidas quedan pendientes."
              : "Te acercas al límite de subida."
            : bytes >= (limit ?? Infinity)
              ? "Has alcanzado la cuota de referencia."
              : "Te acercas a la cuota de referencia."}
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
  const label = configured ? "Almacenamiento en la nube" : "Conecta tu nube";
  const scope = cloud.usage
    ? sidebarScope(cloud.usage, preferences.cloudScope)
    : "account";
  const switchLabel =
    scope === "project"
      ? "Mostrar uso de mi cuenta"
      : "Mostrar uso global de la nube";
  return (
    <div className="relative">
      <button
        type="button"
        className="nav-link grid w-full px-2 text-xs"
        title="Abrir Nube y sincronización"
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
          Lleva Organify a todos tus dispositivos
        </h3>
        <p className="mt-1 text-sm text-muted">
          Conecta tu propio Supabase para sincronizar tus datos y compartir
          espacios con cifrado de extremo a extremo.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" onClick={open}>
          Configurar mi nube
        </Button>
        <button type="button" className="nav-link text-xs" onClick={dismiss}>
          No volver a mostrar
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
        region: String(values.get("region")).trim() || null,
      });
      setFeedback({ message: "Configuración guardada." });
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
        Configurar cuotas y región
      </summary>
      <form
        key={JSON.stringify([
          usage.projectMB,
          defaultMB,
          usage.projectHard,
          usage.defaultHard,
          usage.region,
        ])}
        onSubmit={save}
        onChange={() => setFeedback(undefined)}
        className="mt-3 grid gap-3"
      >
        <div className="grid min-w-0 gap-2">
          <label className="grid min-w-0 gap-1">
            Límite de espacio de la nube (MB)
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
            El límite global siempre es real. Organify pausa las subidas que lo
            superarían. El cálculo incluye la base de datos completa y los
            cambios nuevos.
          </p>
          {(!usage.projectHard || feedback?.repair) && (
            <div className="grid gap-1 text-xs">
              <p>
                Para aplicar el límite también a clientes anteriores, ejecuta
                esta migración en Supabase y pulsa Actualizar.
              </p>
              <CloudLimitUpgrade />
            </div>
          )}
        </div>
        <div className="grid min-w-0 items-end gap-2 sm:grid-cols-2">
          <label className="grid min-w-0 gap-1">
            Predeterminada por cuenta (MB)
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
            label="Tipo de cuota predeterminada"
            hard={usage.defaultHard}
          />
        </div>
        <p className="text-xs text-muted">
          Las cuentas sin excepción usan esta cuota. Deja vacío el campo por
          cuenta para quitar la cuota predeterminada.
        </p>
        <label className="grid min-w-0 gap-1">
          Región del proyecto
          <input
            name="region"
            className="field min-w-0"
            maxLength={80}
            defaultValue={usage.region ?? ""}
          />
        </label>
        <p className="text-xs text-muted">
          Copia la región que figura en Supabase. Esta etiqueta no mueve los
          datos.
        </p>
        <Button disabled={saving} className="justify-self-start" type="submit">
          Guardar
        </Button>
        {feedback && <p role="status">{feedback.message}</p>}
      </form>
    </details>
  );
}

const syncLabels = {
  ...quotaMessages,
  pending: "Conectando",
  synced: "Al día",
  error: "Sincronización interrumpida",
  inactive: "Inactiva",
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
    <li className="grid gap-1 border-b border-line py-3 last:border-0">
      <div className="flex flex-wrap justify-between gap-x-3 font-semibold">
        <span>{name}</span>
        {usage && !mb && <span>{formatSize(usage.bytes)}</span>}
      </div>
      {usage && mb && <QuotaSummary bytes={usage.bytes} mb={mb} hard={hard} />}
      <div className="text-xs text-muted">
        {role}
        {usage &&
          " · " +
            usage.operations.toLocaleString("es-ES") +
            (usage.operations === 1 ? " operación" : " operaciones")}{" "}
        · {quotaNotice(status) ?? syncLabels[status]}
      </div>
      <div className="text-xs text-muted">
        Pendientes de subir · {activity.pending ?? "—"}
      </div>
      <div className="text-xs text-muted">
        Última sincronización ·{" "}
        {activity.last ? time(activity.last) : "Sin confirmar en esta sesión"}
      </div>
    </li>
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
  const { usage, session, checkedAt, loading, error, refresh } = cloud;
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
          <div className="grid gap-2 rounded-xl bg-panel p-4">
            {usage && (
              <div className={`grid gap-4 ${admin ? "md:grid-cols-2" : ""}`}>
                {admin && <Meter usage={usage} scope="project" />}
                <Meter usage={usage} scope="account" />
              </div>
            )}
            {error === "unavailable" && (
              <p role="status">
                No se pudo consultar el almacenamiento. Vuelve a intentarlo
                cuando tengas conexión.
              </p>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-muted">
                {checkedAt && "Consulta · " + time(checkedAt)}
              </span>
              <button
                type="button"
                className="flex items-center gap-1 font-semibold text-accent-ink hover:underline"
                disabled={loading}
                onClick={refresh}
              >
                <InterfaceIcon name="reset" />
                {loading ? "Consultando…" : "Actualizar"}
              </button>
            </div>
          </div>
          {error === "migration" && (
            <CloudSQLHelp missing userId={session.userId} />
          )}
          {usage &&
            (usage.projectBytes !== null ? (
              usage.accountHard === undefined ? (
                <UpgradeQuotas />
              ) : (
                <LimitsForm session={session} usage={usage} refresh={refresh} />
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
          <div>
            <h4 className="font-semibold">Supabase · {sync.email}</h4>
            <p className="text-muted">
              {sync.projectUrl}
              {usage?.region && " · " + usage.region}
            </p>
            <p className="mt-1 text-xs text-muted">
              Copia local y sincronización con cifrado de extremo a extremo
            </p>
            <button
              type="button"
              className="mt-2 font-semibold text-accent-ink hover:underline"
              onClick={onAccount}
            >
              Gestionar conexión
            </button>
          </div>
          <div>
            <h4 className="font-semibold">Historial cifrado por espacio</h4>
            {usage && (
              <p className="mt-1 text-xs text-muted">
                Tu cuenta · {formatSize(accountUsage(usage).bytes)} en Personal
                y espacios propios. Cada espacio cuenta para su propietario.
                Borrar elementos conserva el historial.
              </p>
            )}
            <ul className="mt-2 border-t border-line">
              <SpaceRow
                name="Personal"
                role="Privado"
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
                    role={space.owner ? "Propietario" : "Invitado"}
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
              Gestionar espacios e invitaciones
            </button>
          </div>
        </>
      )}
      <label className="flex items-start gap-2 border-t border-line pt-4">
        <input
          type="checkbox"
          className="mt-1"
          checked={!preferences.hideCloudUsage}
          onChange={(event) =>
            preferences.save({ hideCloudUsage: !event.target.checked })
          }
        />
        Mostrar almacenamiento en la barra lateral
      </label>
      {usage && admin && !preferences.hideCloudUsage && (
        <label className="grid gap-1">
          Resumen de la barra lateral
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
            <option value="project">Nube global</option>
            <option value="account">Mi cuenta</option>
          </select>
        </label>
      )}
    </section>
  );
}
