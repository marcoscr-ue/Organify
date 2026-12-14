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
          {mb ? " de " + formatSize(mb * 1e6) : " · Sin límite propio"}
        </span>
        {mb && (
          <span
            className={
              percent >= 95 ? "font-semibold text-danger" : "text-muted"
            }
          >
            {hard ? "Límite real" : "Aviso"} ·{" "}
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
      <option value="soft">Solo avisar</option>
      <option value="hard">Límite real</option>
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
          ? "Ya no tienes permiso para modificar esta cuota. Actualiza el panel."
          : code === "22023"
            ? "Comprueba la cuota de tu cuenta antes de guardar."
            : "No se pudo guardar la cuota. Vuelve a intentarlo.",
      );
      setBusy(false);
    }
  }
  return (
    <form className="mt-2 grid gap-3 rounded-xl bg-panel p-3" onSubmit={submit}>
      <div className="grid items-end gap-2 sm:grid-cols-2">
        <label className="grid min-w-0 gap-1">
          Cuota (MB)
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
        <ModeSelect name="mode" label="Tipo de cuota" hard={row.hard} />
      </div>
      {maximum && (
        <p className="text-xs text-muted">
          Máximo por espacio según tu cuenta · {maximum} MB
        </p>
      )}
      <p className="text-xs text-muted">
        Un límite real pausa las subidas que lo superarían. Los cambios se
        guardan en local. Borrar elementos conserva el historial.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy}>
          Guardar cuota
        </Button>
        <button
          type="button"
          className="nav-link"
          disabled={busy}
          onClick={cancel}
        >
          Cancelar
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
            {account ? "Usar cuota predeterminada" : "Quitar cuota del espacio"}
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
            Sin límite de cuenta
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
  const query = filter.trim().toLocaleLowerCase("es");
  const filtered = rows
    ?.filter((row) => (row.kind === "account") === (view === "accounts"))
    .map((row) => {
      const name =
        row.kind === "account"
          ? row.email || row.id
          : row.kind === "personal"
            ? "Personal"
            : (names.get(row.id) ?? "Espacio compartido");
      const owner =
        admin && row.kind !== "account" ? row.email || row.owner : "";
      return { row, name, owner };
    })
    .filter(({ name, owner, row }) =>
      [name, owner, row.id].some((value) =>
        value.toLocaleLowerCase("es").includes(query),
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
        {admin
          ? "Gestionar almacenamiento"
          : "Gestionar cuotas de mis espacios"}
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
                  {tab === "accounts" ? "Cuentas" : "Espacios"}
                </button>
              ))}
            </div>
          )}
          <p className="text-xs text-muted">
            {view === "accounts"
              ? "Cada cuenta incluye Personal y todos los espacios de su propiedad. Una cuota individual sustituye a la predeterminada."
              : admin
                ? "Fuera de tus espacios verás el identificador y el propietario. Las cuotas que fijes aquí solo podrán modificarlas los administradores."
                : "Cada espacio comparte la cuota de tu cuenta. Los límites fijados por un administrador están protegidos."}
          </p>
          {error ? (
            <p role="alert">
              No se pudieron consultar las cuotas. Pulsa Actualizar para
              reintentar.
            </p>
          ) : !filtered ? (
            <p role="status">Consultando cuotas…</p>
          ) : (
            <>
              <input
                className="field min-w-0 w-full"
                type="search"
                aria-label="Filtrar cuotas"
                placeholder={
                  admin ? "Buscar por correo, nombre o ID" : "Buscar espacio"
                }
                value={filter}
                onChange={(event) => {
                  setFilter(event.target.value);
                  setEdit("");
                }}
              />
              {saved && (
                <p role="status" className="text-xs text-success">
                  Cuota guardada.
                </p>
              )}
              {!filtered.length && (
                <p className="text-muted">Sin resultados.</p>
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
                            title={`Editar cuota de ${name} ${owner}`.trim()}
                            onClick={() => {
                              setEdit(key);
                              setSaved(false);
                            }}
                          >
                            <InterfaceIcon name="edit" />
                            Editar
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
                          ? "Predeterminada"
                          : row.kind === "account"
                            ? "Personalizada"
                            : row.managed
                              ? "Fijada por administración"
                              : row.mb
                                ? "Fijada por el propietario"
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
