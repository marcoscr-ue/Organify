import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  isSyncProtocolError,
  quotaError,
  type SyncEngine,
} from "@organify/sync";
import { createDeviceUnlockStore } from "@organify/storage";
import { Button } from "@/components/ui/button";
import { canRememberUnlock, protectDeviceUnlock } from "./device-unlock";
import { releasePush, setPushAccount } from "./push";
import {
  createAccountClient,
  quotaNotice,
  type QuotaStatus,
  protocolMessage,
  readSyncProject,
  resumeSync,
  syncConnectionMessage,
  unlockSync,
  type SyncProject,
} from "./sync-connection";
import type { WorkspaceSession } from "./workspace-connection";
import {
  findBoundAccountDatabase,
  readKnownAccounts,
  rememberAccount,
  type ActiveAccount,
} from "./account-databases";

const projectStorageKey = "organify:sync-project";

function selectedClient(project: SyncProject) {
  let slot = "";
  try {
    slot =
      localStorage.getItem(`organify:selected-session:${project.url}`) ?? "";
  } catch {
    // The original session remains available when preferences are unavailable.
  }
  return createAccountClient(project, slot);
}

function readInstalledClient() {
  try {
    return selectedClient(
      readSyncProject(
        import.meta.env.VITE_SUPABASE_URL ?? "",
        import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? "",
      ),
    );
  } catch {
    return undefined;
  }
}

function readSavedClient() {
  try {
    const project: SyncProject = JSON.parse(
      localStorage.getItem(projectStorageKey) ?? "null",
    );
    return selectedClient(readSyncProject(project.url, project.publicKey));
  } catch {
    return undefined;
  }
}

const installedClient = readInstalledClient();
const initialClient = installedClient ?? readSavedClient();
const deviceUnlockStore = canRememberUnlock()
  ? createDeviceUnlockStore()
  : undefined;

export type SyncStatus =
  "inactive" | "pending" | "synced" | "error" | QuotaStatus;

export function useSyncSettings({
  activeEmail,
  onAccount,
  onWorkspaceSession,
}: {
  activeEmail?: string;
  onAccount: (account: ActiveAccount) => void;
  onWorkspaceSession: (session?: WorkspaceSession) => void;
}) {
  const [status, onStatus] = useState<SyncStatus>("inactive");
  const [client, setClient] = useState(initialClient);
  const [knownAccounts, setKnownAccounts] = useState(() =>
    initialClient ? readKnownAccounts(initialClient.projectUrl) : [],
  );
  const [loginEmail, setLoginEmail] = useState("");
  const [account, setAccount] = useState<{
    userId: string;
    email: string;
  }>();
  const [rememberLogin, setRememberLogin] = useState(true);
  const [rememberedUnlock, setRememberedUnlock] = useState(false);
  const [retryRestore, setRetryRestore] = useState(false);
  const [restoreAttempt, setRestoreAttempt] = useState(0);
  const [activeEngine, setActiveEngine] = useState<SyncEngine>();
  const [restoring, setRestoring] = useState(Boolean(initialClient));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [recovery, setRecovery] = useState("");
  const stopRef = useRef<(() => void) | undefined>(undefined);
  const authenticatedUser = useRef<string>(undefined);
  const clients = useRef(new Map<string, NonNullable<typeof client>>());
  if (client)
    clients.current.set(
      JSON.stringify([client.projectUrl, client.slot]),
      client,
    );

  function accountClient(project: SyncProject, slot: string) {
    const key = JSON.stringify([project.url, slot]);
    const existing = clients.current.get(key);
    if (existing) return existing;
    const next = createAccountClient(project, slot);
    clients.current.set(key, next);
    return next;
  }

  const stopAccountSync = useCallback(() => {
    stopRef.current?.();
    stopRef.current = undefined;
    setActiveEngine(undefined);
    onWorkspaceSession(undefined);
    onStatus("inactive");
  }, [onWorkspaceSession]);

  const startSync = useCallback(
    (engine: SyncEngine) => {
      stopRef.current?.();
      const stop = engine.start(
        (error) => {
          onStatus(quotaError(error) ?? "error");
          if (isSyncProtocolError(error)) {
            stopAccountSync();
            onStatus("error");
            setMessage(protocolMessage);
          }
        },
        () => onStatus("synced"),
      );
      stopRef.current = stop;
      setActiveEngine(engine);
    },
    [stopAccountSync],
  );

  useEffect(() => () => stopRef.current?.(), []);
  useEffect(() => {
    if (!client) return;
    client.api.auth.startAutoRefresh();
    const { data } = client.api.auth.onAuthStateChange((event, session) => {
      const userId = session?.user.id;
      if (
        event === "SIGNED_OUT" ||
        (event === "SIGNED_IN" &&
          authenticatedUser.current &&
          authenticatedUser.current !== userId)
      ) {
        stopAccountSync();
        setPushAccount(undefined);
        setAccount(undefined);
        setRememberedUnlock(false);
        setRetryRestore(false);
        setRecovery("");
        if (session) setRestoreAttempt((attempt) => attempt + 1);
      }
      authenticatedUser.current = userId;
    });
    return () => {
      data.subscription.unsubscribe();
      client.api.auth.stopAutoRefresh();
    };
  }, [client, stopAccountSync]);
  useEffect(() => {
    if (!client) return;
    let active = true;
    void client.api.auth
      .getSession()
      .then(async ({ data, error }) => {
        if (!active) return;
        if (error) throw error;
        if (!data.session) {
          setPushAccount(undefined);
          setAccount(undefined);
          setRememberedUnlock(false);
          setLoginEmail(
            readKnownAccounts(client.projectUrl).find(
              (entry) => entry.sessionSlot === client.slot,
            )?.email ?? "",
          );
          return;
        }
        const user = data.session.user;
        const info = {
          userId: user.id,
          email: user.email ?? "",
          sessionSlot: client.slot,
        };
        authenticatedUser.current = user.id;
        setAccount(info);
        setKnownAccounts(rememberAccount(client.projectUrl, info));
        try {
          localStorage.setItem(
            `organify:selected-session:${client.projectUrl}`,
            client.slot,
          );
        } catch {
          setMessage(
            "La cuenta activa se conservará hasta que cierres la app.",
          );
        }
        const [saved, boundDatabase] = await Promise.all([
          deviceUnlockStore?.read(client.projectUrl, user.id),
          findBoundAccountDatabase(client.projectUrl, user.id),
        ]);
        if (!active || authenticatedUser.current !== user.id) return;
        if (boundDatabase)
          setPushAccount({
            api: client.api,
            projectUrl: client.projectUrl,
            userId: user.id,
            database: boundDatabase,
          });
        setRememberedUnlock(Boolean(saved));
        if (!saved) return;
        onStatus("pending");
        const { engine, key, database } = await resumeSync(client.api, saved);
        if (active && authenticatedUser.current === user.id) {
          onAccount({ database, email: info.email });
          setPushAccount({
            api: client.api,
            projectUrl: client.projectUrl,
            userId: user.id,
            database,
          });
          startSync(engine);
          onWorkspaceSession({ api: client.api, userId: user.id, key });
        }
      })
      .catch((error: unknown) => {
        if (!active) return;
        setMessage(syncConnectionMessage(error));
        setRetryRestore(true);
        onStatus("error");
      })
      .finally(() => {
        if (active) setRestoring(false);
      });
    return () => {
      active = false;
    };
  }, [client, onAccount, onWorkspaceSession, restoreAttempt, startSync]);

  const restoreAgain = useCallback(() => {
    setMessage("");
    setRetryRestore(false);
    setRestoring(true);
    onStatus("inactive");
    setRestoreAttempt((attempt) => attempt + 1);
  }, []);

  useEffect(() => {
    if (!retryRestore || busy) return;
    window.addEventListener("online", restoreAgain);
    return () => window.removeEventListener("online", restoreAgain);
  }, [busy, restoreAgain, retryRestore]);

  function saveProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    try {
      const project = readSyncProject(
        String(data.get("url")),
        String(data.get("publicKey")),
      );
      setClient(createAccountClient(project));
      setKnownAccounts(readKnownAccounts(project.url));
      setRestoring(true);
      setMessage("");
      onStatus("inactive");
      try {
        localStorage.setItem(projectStorageKey, JSON.stringify(project));
      } catch {
        onStatus("error");
        setMessage(
          "La configuración se conservará hasta que cierres o recargues la app.",
        );
      }
    } catch (error) {
      onStatus("error");
      setMessage(syncConnectionMessage(error));
    }
  }

  if (!client) {
    const content = (
      <form className="grid min-w-0 gap-2 text-sm" onSubmit={saveProject}>
        <h3 className="font-semibold">Configurar Supabase</h3>
        <label className="grid gap-1">
          URL del proyecto
          <input className="field min-w-0" name="url" type="url" required />
        </label>
        <label className="grid gap-1">
          Clave pública del proyecto
          <input
            className="field min-w-0"
            name="publicKey"
            autoComplete="off"
            placeholder="sb_publishable_…"
            required
          />
        </label>
        <Button type="submit">Guardar configuración</Button>
        {message && <p role="status">{message}</p>}
      </form>
    );
    return {
      status,
      content,
      projectUrl: undefined,
      email: undefined,
      activeEngine,
    };
  }
  const { api, projectUrl, project } = client;

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || restoring) return;
    const data = new FormData(event.currentTarget);
    const email = String(data.get("email") ?? "");
    const password = String(data.get("password") ?? "");
    setBusy(true);
    setMessage("");
    setRetryRestore(false);
    onStatus("inactive");
    try {
      const normalizedEmail = email.trim().toLowerCase();
      const known = knownAccounts.find(
        (entry) => entry.email.toLowerCase() === normalizedEmail,
      );
      const next = accountClient(
        project,
        known?.sessionSlot ?? normalizedEmail,
      );
      await next.api.auth.getSession();
      next.setRememberSession(rememberLogin);
      const { error } = await next.api.auth.signInWithPassword({
        email,
        password,
      });
      if (error) throw error;
      setClient(next);
      setRestoring(true);
      setRestoreAttempt((attempt) => attempt + 1);
    } catch (error) {
      onStatus("error");
      setMessage(syncConnectionMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function unlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!account || busy || restoring) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const secret = String(data.get("secret") ?? "");
    const method =
      data.get("method") === "recovery" ? "recovery" : "passphrase";
    const initialize = data.get("initialize") === "on";
    const rememberUnlock = data.get("rememberUnlock") === "on";
    if (method === "passphrase" && secret.trim().length < 12) {
      onStatus("error");
      setMessage("Usa una frase de cifrado de al menos 12 caracteres.");
      return;
    }

    setBusy(true);
    setMessage("");
    setRetryRestore(false);
    onStatus("pending");
    try {
      const { data: login, error } = await api.auth.getUser();
      if (error) throw error;
      const userId = login.user.id;
      if (userId !== account.userId || authenticatedUser.current !== userId)
        return;
      const { engine, recoveryKey, key, envelopeId, database } =
        await unlockSync(api, projectUrl, userId, secret, method, initialize);
      if (authenticatedUser.current !== userId) return;
      if (recoveryKey) setRecovery(recoveryKey);
      if (deviceUnlockStore) {
        try {
          if (rememberUnlock) {
            const saved = await protectDeviceUnlock(
              { projectUrl, userId, envelopeId },
              key,
            );
            await deviceUnlockStore.save(saved);
          } else {
            await deviceUnlockStore.forget(projectUrl, userId);
          }
          setRememberedUnlock(rememberUnlock);
        } catch {
          if (rememberUnlock || rememberedUnlock) {
            setMessage(
              rememberUnlock
                ? "No se pudo recordar el desbloqueo en este dispositivo."
                : "No se pudo borrar el desbloqueo guardado en este dispositivo.",
            );
          }
        }
      }
      if (authenticatedUser.current !== userId) return;
      onAccount({ database, email: account.email });
      setPushAccount({ api, projectUrl, userId, database });
      startSync(engine);
      onWorkspaceSession({ api, userId, key });
      form.reset();
    } catch (error) {
      onStatus("error");
      setMessage(syncConnectionMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function forgetUnlock() {
    if (!account) return;
    setBusy(true);
    try {
      await deviceUnlockStore?.forget(projectUrl, account.userId);
      setRememberedUnlock(false);
      setRetryRestore(false);
      if (!activeEngine) onStatus("inactive");
      setMessage("El desbloqueo guardado se ha borrado.");
    } catch {
      setMessage(
        "No se pudo borrar el desbloqueo guardado en este dispositivo.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function endSession() {
    await releasePush();
    setPushAccount(undefined);
    const { error } = await api.auth.signOut({ scope: "local" });
    if (error) throw error;
    setAccount(undefined);
    setRememberLogin(true);
  }

  async function switchAccount(nextEmail: string, slot?: string) {
    if (busy || restoring) return;
    setBusy(true);
    stopAccountSync();
    setRecovery("");
    setMessage("");
    setRetryRestore(false);
    try {
      await releasePush();
      setPushAccount(undefined);
      const next = accountClient(
        project,
        slot ?? nextEmail.trim().toLowerCase(),
      );
      authenticatedUser.current = undefined;
      setAccount(undefined);
      setRememberedUnlock(false);
      setLoginEmail(nextEmail);
      setRememberLogin(true);
      setRestoring(true);
      setClient(next);
      setRestoreAttempt((attempt) => attempt + 1);
    } finally {
      setBusy(false);
    }
  }

  async function disconnect() {
    stopAccountSync();
    setRecovery("");
    setMessage("");
    setBusy(true);
    setRetryRestore(false);
    try {
      const forgetError = account
        ? await deviceUnlockStore
            ?.forget(projectUrl, account.userId)
            .catch((error: unknown) => ({ error }))
        : undefined;
      await endSession();
      setLoginEmail(account?.email ?? "");
      if (forgetError) throw forgetError.error;
      setMessage("Sesión cerrada. Sincronización pausada.");
    } catch (error) {
      onStatus("error");
      setMessage(syncConnectionMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function changeProject() {
    stopAccountSync();
    setBusy(true);
    try {
      await endSession();
      await api.auth.dispose();
      setClient(undefined);
      setRetryRestore(false);
      setLoginEmail("");
      setMessage("");
    } catch (error) {
      onStatus("error");
      setMessage(syncConnectionMessage(error));
    } finally {
      setBusy(false);
    }
  }

  const content = (
    <section aria-label="Sincronización" className="min-w-0 text-sm">
      <h3 className="font-semibold">Sincronización</h3>
      {activeEmail && activeEmail !== account?.email && (
        <p className="mt-2 break-words text-muted">
          Datos locales abiertos de <strong>{activeEmail}</strong>.
        </p>
      )}
      {account && (
        <p className="mt-2 break-words text-muted">
          {account.email ? (
            <>
              Sesión iniciada como <strong>{account.email}</strong>.
            </>
          ) : (
            "Sesión iniciada."
          )}
        </p>
      )}
      {!restoring && (account || knownAccounts.length > 0) && (
        <div className="mt-2 grid gap-2">
          {knownAccounts.some(({ userId }) => userId !== account?.userId) && (
            <label className="grid gap-1">
              Cambiar de cuenta
              <select
                className="field"
                value=""
                disabled={busy}
                onChange={(event) => {
                  const next = knownAccounts.find(
                    ({ userId }) => userId === event.currentTarget.value,
                  );
                  if (next) void switchAccount(next.email, next.sessionSlot);
                }}
              >
                <option value="" disabled>
                  Elige una cuenta
                </option>
                {knownAccounts
                  .filter(({ userId }) => userId !== account?.userId)
                  .map(({ userId, email }) => (
                    <option key={userId} value={userId}>
                      {email}
                    </option>
                  ))}
              </select>
            </label>
          )}
          {account && (
            <Button
              type="button"
              disabled={busy}
              onClick={() => void switchAccount("", "__login__")}
            >
              Añadir otra cuenta
            </Button>
          )}
          {account && (
            <p className="text-muted">
              Las cuentas recordadas se abren al seleccionarlas. Guarda también
              su desbloqueo para entrar directamente.
            </p>
          )}
        </div>
      )}
      {restoring ? (
        <p role="status" className="mt-2 text-muted">
          Comprobando la sesión…
        </p>
      ) : activeEngine ? (
        <p role="status" className="mt-2 text-muted">
          {quotaNotice(status) ??
            (status === "error"
              ? "Sincronización interrumpida. Se volverá a intentar automáticamente."
              : status === "synced"
                ? "Sincronización al día."
                : "Conectando con la sincronización…")}
        </p>
      ) : !account ? (
        <form onSubmit={signIn} className="mt-2 grid min-w-0 gap-2">
          <label className="grid gap-1">
            Correo
            <input
              className="field min-w-0"
              name="email"
              type="email"
              autoComplete="username"
              value={loginEmail}
              onChange={(event) => setLoginEmail(event.currentTarget.value)}
              required
            />
          </label>
          <label className="grid gap-1">
            Contraseña de acceso
            <input
              className="field min-w-0"
              name="password"
              type="password"
              autoComplete="current-password"
              required
            />
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              name="remember"
              checked={rememberLogin}
              onChange={(event) =>
                setRememberLogin(event.currentTarget.checked)
              }
            />
            Mantener sesión iniciada
          </label>
          <Button type="submit" disabled={busy}>
            {busy ? "Iniciando sesión…" : "Iniciar sesión"}
          </Button>
        </form>
      ) : (
        <form onSubmit={unlock} className="mt-2 grid min-w-0 gap-2">
          <p className="text-muted">
            Desbloquea el cifrado para abrir los datos de esta cuenta.
          </p>
          <label className="grid gap-1">
            Método
            <select className="field" name="method">
              <option value="passphrase">Frase de cifrado</option>
              <option value="recovery">Clave de recuperación</option>
            </select>
          </label>
          <label className="grid gap-1">
            Frase o clave
            <input
              className="field min-w-0"
              name="secret"
              type="password"
              autoComplete="off"
              required
            />
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" name="initialize" />
            Configurar el primer dispositivo
          </label>
          {deviceUnlockStore && (
            <div className="grid gap-1">
              <label className="flex items-center gap-2">
                <input type="checkbox" name="rememberUnlock" defaultChecked />
                Recordar el desbloqueo en este dispositivo
              </label>
              <p className="text-muted">
                Con la sesión y el desbloqueo recordados, puedes entrar en esta
                cuenta directamente desde el selector.
              </p>
            </div>
          )}
          <p className="text-muted">
            Usa una frase distinta de tu contraseña de acceso. Guarda la frase y
            la clave de recuperación para poder recuperar tus datos.
          </p>
          <Button type="submit" disabled={busy}>
            {busy ? "Desbloqueando…" : "Desbloquear"}
          </Button>
        </form>
      )}
      {retryRestore && !restoring && (
        <Button
          type="button"
          className="mt-2"
          disabled={busy}
          onClick={restoreAgain}
        >
          Reintentar la restauración
        </Button>
      )}
      {account && (
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2">
          {rememberedUnlock && !restoring && (
            <Button
              type="button"
              disabled={busy}
              onClick={() => void forgetUnlock()}
            >
              Olvidar desbloqueo
            </Button>
          )}
          <Button
            type="button"
            className={`bg-red-700 text-white hover:bg-red-800 ${activeEngine ? "" : "w-full"}`}
            disabled={busy || restoring}
            onClick={() => void disconnect()}
          >
            {rememberedUnlock
              ? "Cerrar sesión y olvidar desbloqueo"
              : "Cerrar sesión"}
          </Button>
        </div>
      )}
      {!installedClient && !account && !restoring && (
        <Button
          className="mt-2 bg-transparent text-foreground hover:bg-panel"
          type="button"
          disabled={busy}
          onClick={() => void changeProject()}
        >
          Cambiar configuración de Supabase
        </Button>
      )}
      {message && (
        <p role="status" className="mt-2 break-words">
          {message}
        </p>
      )}
      {recovery && (
        <label className="mt-2 grid gap-1">
          Copia la clave de recuperación
          <input
            className="field min-w-0"
            value={recovery}
            readOnly
            onFocus={(event) => event.target.select()}
          />
        </label>
      )}
    </section>
  );
  return { status, content, projectUrl, email: account?.email, activeEngine };
}
