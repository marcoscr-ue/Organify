import { Capacitor, registerPlugin } from "@capacitor/core";
import { SettingsSwitch } from "./settings-switch";
import { InterfaceIcon } from "./interface-icon";
import { useSharedSnapshots } from "./workspace-overview";
import { useId, useState, useMemo } from "react";
import { Button } from "@/components/ui/button";
import {
  parseOrganifyTransfer,
  type ExportSelection,
  type OrganifyTransfer,
  type TaskRepositories,
  type TaskSnapshot,
} from "@organify/storage";

type ExportKind = ExportSelection["kind"];
type SelectionType = "tasks" | "routines" | "events";
type Selection = Record<SelectionType, string[]>;
type Result = { text: string; error?: boolean };

export interface TransferDestination {
  id: string;
  name: string;
  repositories: TaskRepositories;
  shared?: boolean;
}

const androidFiles = registerPlugin<{
  save(options: {
    filename: string;
    contents: string;
  }): Promise<{ saved: boolean }>;
}>("OrganifyFiles");

async function saveTransfer(file: OrganifyTransfer) {
  const date = new Date().toISOString().slice(0, 10);
  const name = file.workspace.name
    .trim()
    .replace(/[^\p{L}\p{N}-]+/gu, "-")
    .slice(0, 60);
  const filename = `Organify-${name}-${date}.organify.json`;
  const contents = JSON.stringify(file, null, 2) + "\n";
  if (Capacitor.getPlatform() === "android")
    return (await androidFiles.save({ filename, contents })).saved
      ? "saved"
      : "cancelled";

  const url = URL.createObjectURL(
    new Blob([contents], { type: "application/json" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return "downloaded";
}

export function DataTransferSettings({
  source: current,
  destinations,
  snapshot: currentSnapshot,
  activeProject,
}: {
  source: TransferDestination;
  destinations: TransferDestination[];
  snapshot?: TaskSnapshot;
  activeProject?: string;
}) {
  const [mode, setMode] = useState<"export" | "import">("export");
  const [sourceId, setSourceId] = useState(current.id);
  const source = destinations.find((d) => d.id === sourceId) ?? current;
  const extra = useMemo(
    () => (source === current ? [] : [source]),
    [source, current],
  );
  const snapshots = useSharedSnapshots(extra);
  const snapshot =
    source === current ? currentSnapshot : snapshots.get(source.repositories);
  const [kind, setKind] = useState<ExportKind>("workspace");
  const [projectChoice, setProjectChoice] = useState<string>();
  const [selection, setSelection] = useState<Selection>({
    tasks: [],
    routines: [],
    events: [],
  });
  const [destinationId, setDestinationId] = useState(source.id);
  const [file, setFile] = useState<{ name: string; data: OrganifyTransfer }>();
  const [exportResult, setExportResult] = useState<Result>();
  const [importResult, setImportResult] = useState<Result>();
  const [busy, setBusy] = useState<"export" | "read" | "import">();
  const fieldId = useId();

  const destination = destinations.find(({ id }) => id === destinationId);
  const projectId =
    projectChoice ?? (current === source ? activeProject : undefined) ?? "";
  const projects = snapshot?.projects ?? [];
  const series = new Map<
    string,
    { id: string; title: string; projectId?: string | null }
  >();
  for (const event of snapshot?.events ?? []) {
    const id = event.groupId ?? event.id;
    if (!series.has(id)) series.set(id, { ...event, id });
  }
  const options = [
    { type: "tasks", heading: "Tareas", entries: snapshot?.items ?? [] },
    {
      type: "routines",
      heading: "Rutinas",
      entries: (snapshot?.routines ?? []).map(({ id, name, projectId }) => ({
        id,
        title: name,
        projectId,
      })),
    },
    {
      type: "events",
      heading: "Eventos y series",
      entries: [...series.values()],
    },
  ] as const;
  const canExport =
    kind === "workspace" ||
    (kind === "project" && projects.some(({ id }) => id === projectId)) ||
    (kind === "selection" &&
      Object.values(selection).some((ids) => ids.length > 0));

  const hasContent =
    file &&
    [
      file.data.projects,
      file.data.tasks,
      file.data.routines,
      file.data.events,
    ].some(({ length }) => length > 0);

  function toggle(type: SelectionType, id: string, checked: boolean) {
    setSelection((previous) => ({
      ...previous,
      [type]: checked
        ? [...previous[type], id]
        : previous[type].filter((value) => value !== id),
    }));
  }

  async function exportFile() {
    if (busy || !canExport || !snapshot || source.id !== sourceId) return;
    setBusy("export");
    setExportResult(undefined);
    try {
      const scope: ExportSelection =
        kind === "workspace"
          ? { kind }
          : kind === "project"
            ? { kind, id: projectId }
            : { kind, ...selection };
      const exported = await source.repositories.transfer.export(
        source.name,
        scope,
      );
      const outcome = await saveTransfer(exported);
      if (outcome !== "cancelled")
        setExportResult({
          text:
            outcome === "saved" ? "Archivo guardado." : "Descarga iniciada.",
        });
    } catch (error) {
      setExportResult({
        error: true,
        text:
          error instanceof Error
            ? error.message
            : "No se pudo exportar el archivo.",
      });
    } finally {
      setBusy(undefined);
    }
  }

  async function readFile(selected?: File) {
    if (!selected || busy) return;
    setBusy("read");
    setFile(undefined);
    setImportResult(undefined);
    try {
      const data = parseOrganifyTransfer(await selected.text());
      setFile({ name: selected.name, data });
    } catch (error) {
      setImportResult({
        error: true,
        text:
          error instanceof Error
            ? error.message
            : "No se pudo leer el archivo.",
      });
    } finally {
      setBusy(undefined);
    }
  }

  async function importFile() {
    if (busy || !destination || !file || !hasContent) return;
    setBusy("import");
    setImportResult(undefined);
    try {
      await destination.repositories.transfer.import(file.data);
      setFile(undefined);
      setImportResult({
        text: `Importación completada en «${destination.name}».`,
      });
    } catch {
      setImportResult({
        error: true,
        text: "No se pudo completar la importación. Puedes volver a intentarlo.",
      });
    } finally {
      setBusy(undefined);
    }
  }

  return (
    <div className="grid gap-5">
      <SettingsSwitch
        label="Operación con archivos"
        value={mode}
        change={setMode}
        disabled={!!busy}
        options={[
          { id: "export", label: "Exportar", icon: "up" },
          { id: "import", label: "Importar", icon: "down" },
        ]}
      />
      {mode === "export" ? (
        <section className="grid min-w-0 gap-4 text-sm">
          <div className="grid min-w-0 gap-3 md:grid-cols-2">
            <label className="grid min-w-0 gap-1">
              Espacio de origen
              <select
                className="field min-w-0"
                value={source.id === sourceId ? sourceId : ""}
                disabled={!!busy || destinations.length === 1}
                onChange={(e) => {
                  setSourceId(e.target.value);
                  setSelection({ tasks: [], routines: [], events: [] });
                  setProjectChoice(undefined);
                  setExportResult(undefined);
                  setKind("workspace");
                }}
              >
                {source.id !== sourceId && (
                  <option value="">Elige un espacio</option>
                )}
                {destinations.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="grid gap-1 text-sm">
              <label htmlFor={`${fieldId}-scope`}>Contenido</label>
              <select
                id={`${fieldId}-scope`}
                className="field min-w-0"
                value={kind}
                disabled={Boolean(busy)}
                onChange={(event) => {
                  setKind(event.currentTarget.value as ExportKind);
                  setExportResult(undefined);
                }}
              >
                <option value="workspace">Espacio completo</option>
                <option value="project" disabled={!projects.length}>
                  Un proyecto y su contenido
                </option>
                <option value="selection">Elegir elementos</option>
              </select>
            </div>
          </div>
          {snapshot === null && (
            <p role="alert" className="text-danger">
              No se pudo leer el espacio.
            </p>
          )}
          {kind === "workspace" && snapshot && source.id === sourceId && (
            <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
              {[{ heading: "Proyectos", entries: projects }, ...options].map(
                ({ heading, entries }) => (
                  <div
                    key={heading}
                    className="rounded-lg border border-line p-3"
                  >
                    <strong className="block text-lg tabular-nums">
                      {entries.length}
                    </strong>
                    <span className="text-xs text-muted">{heading}</span>
                  </div>
                ),
              )}
            </div>
          )}
          {kind === "project" && (
            <div className="grid gap-1 text-sm">
              <label htmlFor={`${fieldId}-project`}>Proyecto</label>
              <select
                id={`${fieldId}-project`}
                className="field min-w-0"
                value={projectId}
                disabled={Boolean(busy)}
                onChange={(event) =>
                  setProjectChoice(event.currentTarget.value)
                }
              >
                <option value="">Elige un proyecto</option>
                {projects.map(({ id, name }) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            </div>
          )}
          {kind === "selection" && (
            <div className="grid gap-2">
              <p className="text-sm text-muted">
                La selección incluye los proyectos vinculados.
              </p>
              <div className="flex items-center justify-between gap-2 text-xs">
                <strong>
                  {Object.values(selection).flat().length} seleccionados
                </strong>
                <button
                  type="button"
                  disabled={!!busy}
                  className="font-medium text-accent-ink"
                  onClick={() =>
                    setSelection({ tasks: [], routines: [], events: [] })
                  }
                >
                  Limpiar selección
                </button>
              </div>
              <div className="max-h-52 space-y-3 overflow-y-auto rounded-md border border-line p-2.5">
                {options.map(
                  ({ type, heading, entries }) =>
                    entries.length > 0 && (
                      <fieldset
                        key={type}
                        className="space-y-1"
                        disabled={Boolean(busy)}
                      >
                        <legend className="text-sm font-medium">
                          {heading}
                        </legend>
                        {entries.map(({ id, title, projectId }) => {
                          const project = projects.find(
                            ({ id }) => id === projectId,
                          );
                          return (
                            <label
                              key={id}
                              className="flex items-start gap-2 text-sm"
                            >
                              <input
                                type="checkbox"
                                className="mt-1"
                                checked={selection[type].includes(id)}
                                onChange={(event) =>
                                  toggle(type, id, event.currentTarget.checked)
                                }
                              />
                              <span className="min-w-0 wrap-anywhere">
                                {title}
                                {project && (
                                  <span className="ml-1.5 text-xs text-muted">
                                    · {project.name}
                                  </span>
                                )}
                              </span>
                            </label>
                          );
                        })}
                      </fieldset>
                    ),
                )}
                {options.every(({ entries }) => !entries.length) && (
                  <p className="text-sm text-muted">
                    No hay elementos para elegir.
                  </p>
                )}
              </div>
            </div>
          )}
          <p className="rounded-lg bg-panel p-3 text-xs text-muted">
            El archivo JSON se guarda en texto legible. Cualquiera que tenga
            acceso al archivo podrá leer sus datos.
          </p>
          <Button
            type="button"
            className="justify-self-start"
            disabled={
              !snapshot || source.id !== sourceId || !canExport || Boolean(busy)
            }
            onClick={() => void exportFile()}
          >
            <InterfaceIcon name="up" className="mr-1.5 size-4" />
            {busy === "export" ? "Exportando…" : "Exportar archivo"}
          </Button>
          {exportResult && <TransferMessage result={exportResult} />}
        </section>
      ) : (
        <section className="grid min-w-0 gap-4">
          <label className="grid cursor-pointer justify-items-center gap-2 rounded-xl border border-dashed border-control-line bg-panel p-5 text-center text-sm hover:border-primary focus-within:ring-2 focus-within:ring-primary">
            <span className="grid size-10 place-items-center rounded-xl bg-tint text-accent-ink">
              <InterfaceIcon name="down" className="size-5" />
            </span>
            <strong className="text-accent-ink">
              {file ? "Elegir otro archivo" : "Elegir archivo de Organify"}
            </strong>
            <span className="text-xs text-muted">
              Selecciona un JSON para revisar su contenido antes de importarlo.
            </span>
            <input
              type="file"
              accept=".json,application/json"
              className="sr-only"
              disabled={Boolean(busy)}
              onChange={(event) => {
                const selected = event.currentTarget.files?.[0];
                event.currentTarget.value = "";
                void readFile(selected);
              }}
            />
          </label>
          {busy === "read" && (
            <p role="status" className="text-sm text-muted">
              Comprobando archivo…
            </p>
          )}
          {file && (
            <div className="grid gap-3">
              <div className="rounded-md border border-line bg-panel p-2.5 text-sm wrap-anywhere">
                <p className="font-medium">{file.name}</p>
                <p className="text-muted">
                  Origen «{file.data.workspace.name}»
                </p>
                <ul className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
                  <li>
                    Proyectos <strong>{file.data.projects.length}</strong>
                  </li>
                  <li>
                    Tareas <strong>{file.data.tasks.length}</strong>
                  </li>
                  <li>
                    Rutinas <strong>{file.data.routines.length}</strong>
                  </li>
                  <li>
                    Eventos y series <strong>{file.data.events.length}</strong>
                  </li>
                </ul>
              </div>
              <div className="grid gap-1 text-sm">
                <label htmlFor={`${fieldId}-destination`}>
                  Espacio de destino
                </label>
                <select
                  id={`${fieldId}-destination`}
                  className="field min-w-0"
                  value={destination?.id ?? ""}
                  disabled={Boolean(busy)}
                  onChange={(event) =>
                    setDestinationId(event.currentTarget.value)
                  }
                >
                  {!destination && <option value="">Elige un espacio</option>}
                  {destinations.map(({ id, name }) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </select>
              </div>
              <p className="text-sm text-muted">
                {hasContent
                  ? "Cada importación crea copias nuevas, incluso si vuelves a elegir el mismo archivo."
                  : "El archivo no contiene elementos para importar."}
              </p>
              {hasContent && destination?.shared && (
                <p className="text-sm text-muted">
                  Los miembros de «{destination.name}» podrán ver las copias
                  cuando se sincronicen.
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  disabled={!destination || Boolean(busy) || !hasContent}
                  onClick={() => void importFile()}
                >
                  {busy === "import" ? "Importando…" : "Importar copias"}
                </Button>
                <button
                  type="button"
                  className="topbar-button px-3"
                  disabled={Boolean(busy)}
                  onClick={() => {
                    setFile(undefined);
                    setImportResult(undefined);
                  }}
                >
                  Cancelar
                </button>
              </div>
            </div>
          )}
          {importResult && <TransferMessage result={importResult} />}
        </section>
      )}
    </div>
  );
}

function TransferMessage({ result }: { result: Result }) {
  return (
    <p
      role={result.error ? "alert" : "status"}
      className={
        "rounded-lg bg-panel p-3 text-sm " +
        (result.error ? "text-danger" : "text-success")
      }
    >
      {result.text}
    </p>
  );
}
