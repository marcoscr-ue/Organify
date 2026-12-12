import { Capacitor, registerPlugin } from "@capacitor/core";
import { useId, useState } from "react";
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
  source,
  destinations,
  snapshot,
  activeProject,
}: {
  source: TransferDestination;
  destinations: TransferDestination[];
  snapshot?: TaskSnapshot;
  activeProject?: string;
}) {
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
  const projectId = projectChoice ?? activeProject ?? "";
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
    if (busy || !canExport) return;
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
      <section className="grid gap-3">
        <h3 className="text-sm font-semibold">Exportar</h3>
        <p className="text-sm text-muted">
          Espacio de origen{" "}
          <strong className="font-medium text-foreground">{source.name}</strong>
        </p>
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
        {kind === "project" && (
          <div className="grid gap-1 text-sm">
            <label htmlFor={`${fieldId}-project`}>Proyecto</label>
            <select
              id={`${fieldId}-project`}
              className="field min-w-0"
              value={projectId}
              disabled={Boolean(busy)}
              onChange={(event) => setProjectChoice(event.currentTarget.value)}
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
            <div className="max-h-52 space-y-3 overflow-y-auto rounded-md border border-line p-2.5">
              {options.map(
                ({ type, heading, entries }) =>
                  entries.length > 0 && (
                    <fieldset
                      key={type}
                      className="space-y-1"
                      disabled={Boolean(busy)}
                    >
                      <legend className="text-sm font-medium">{heading}</legend>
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
        <p className="text-sm text-muted">
          El archivo JSON se guarda en texto legible. Cualquiera que tenga
          acceso al archivo podrá leer sus datos.
        </p>
        <Button
          type="button"
          className="justify-self-start"
          disabled={!canExport || Boolean(busy)}
          onClick={() => void exportFile()}
        >
          {busy === "export" ? "Exportando…" : "Exportar archivo"}
        </Button>
        {exportResult && <TransferMessage result={exportResult} />}
      </section>

      <section className="grid gap-3 border-t border-line pt-4">
        <h3 className="text-sm font-semibold">Importar</h3>
        <label className="grid gap-1 text-sm">
          Archivo de Organify
          <input
            type="file"
            accept=".json,application/json"
            className="field min-w-0"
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
              <p className="text-muted">Origen «{file.data.workspace.name}»</p>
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
    </div>
  );
}

function TransferMessage({ result }: { result: Result }) {
  return (
    <p
      role={result.error ? "alert" : "status"}
      className={result.error ? "text-sm text-danger" : "text-sm text-muted"}
    >
      {result.text}
    </p>
  );
}
