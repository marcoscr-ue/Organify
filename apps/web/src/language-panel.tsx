import { useEffect, useState } from "react";
import type { LanguageInfo } from "@organify/storage";
import { locale, msg } from "./i18n";
import {
  activate,
  catalog,
  download,
  installedLanguages,
  removeLanguage,
} from "./language-packages";
import { InterfaceIcon } from "./interface-icon";

export function LanguagePanel() {
  const [installed, setInstalled] = useState<LanguageInfo[]>([]);
  const [available, setAvailable] = useState<LanguageInfo[]>([]);
  const [removing, setRemoving] = useState<LanguageInfo>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [query, setQuery] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    installedLanguages()
      .then((files) => {
        if (current) setInstalled(files);
      })
      .catch(() => {
        if (current) setError(true);
      });
    catalog()
      .then((entries) => {
        if (current) {
          setAvailable(entries);
          setUnavailable(false);
        }
      })
      .catch(() => {
        if (current) setUnavailable(true);
      });
    return () => {
      current = false;
    };
  }, [attempt]);
  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(false);
    try {
      const reload = await action();
      if (reload !== false) window.location.reload();
      else setAttempt((n) => n + 1);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  const matches = (name: string) =>
    name.toLowerCase().includes(query.trim().toLowerCase());
  const next = available.filter(
    (item) =>
      !installed.some((f) => f.code === item.code) && matches(item.name),
  );
  const installedRows = [
    { code: "en", name: "English (US)", revision: 0, bytes: 0, sha256: "" },
    ...installed,
  ].filter((item) => matches(item.name));
  if (removing)
    return (
      <div className="grid gap-4 text-sm">
        <p>
          {removing.code === locale
            ? msg("Remove {0} and switch to English?", removing.name)
            : msg("Remove {0}?", removing.name)}
        </p>
        <div className="flex justify-end gap-3">
          <button
            type="button"
            className="nav-link"
            onClick={() => setRemoving(undefined)}
          >
            {msg("Cancel")}
          </button>
          <button
            type="button"
            className="rounded-md bg-danger px-4 py-2 text-white"
            onClick={() => {
              setRemoving(undefined);
              void run(() => removeLanguage(removing.code));
            }}
          >
            {msg("Delete")}
          </button>
        </div>
      </div>
    );
  return (
    <div className="grid gap-4 text-sm">
      <input
        type="search"
        className="field w-full"
        aria-label={msg("Search languages")}
        placeholder={msg("Search languages")}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <section>
        <h3 className="mb-1 text-xs font-semibold text-muted">
          {msg("Installed")}
        </h3>
        {installedRows.map((item) => {
          const active = item.code === locale;
          const update = available.find(
            (f) => f.code === item.code && f.revision > item.revision,
          );
          return (
            <div
              key={item.code}
              className="flex items-center gap-2 border-b border-line py-2"
            >
              <button
                type="button"
                className="flex min-h-10 flex-1 items-center gap-2 text-left enabled:hover:text-accent-ink"
                disabled={busy || active}
                aria-pressed={active}
                onClick={() => run(() => activate(item.code))}
              >
                <span className="w-4 text-accent-ink">
                  {active && <InterfaceIcon name="check" />}
                </span>
                <span lang={item.code}>{item.name}</span>
              </button>
              <span className="text-xs text-muted">
                {item.bytes
                  ? Math.ceil(item.bytes / 1024) + " KB"
                  : msg("Built in")}
              </span>
              {update && (
                <button
                  type="button"
                  disabled={busy}
                  className="text-accent-ink"
                  onClick={() => run(() => download(update))}
                >
                  {msg("Update")}
                </button>
              )}
              {item.code !== "en" && (
                <button
                  type="button"
                  className="topbar-button w-9"
                  disabled={busy}
                  aria-label={msg("Remove {0}", item.name)}
                  title={msg("Remove {0}", item.name)}
                  onClick={() => setRemoving(item)}
                >
                  <InterfaceIcon name="trash" />
                </button>
              )}
            </div>
          );
        })}
      </section>
      {next.length > 0 && (
        <section>
          <h3 className="text-xs font-semibold text-muted">
            {msg("Available")}
          </h3>
          {next.map((item) => (
            <button
              key={item.code}
              type="button"
              disabled={busy}
              className="flex w-full items-center gap-3 rounded-md p-2 text-left enabled:hover:bg-panel"
              onClick={() => run(() => download(item))}
            >
              <span className="flex-1" lang={item.code}>
                {item.name}
              </span>
              <span className="text-xs text-muted">
                {Math.ceil(item.bytes / 1024)} KB
              </span>
              <span className="text-accent-ink">{msg("Download")}</span>
              <InterfaceIcon name="down" />
            </button>
          ))}
        </section>
      )}
      {!next.length && !installedRows.length && <p>{msg("No results.")}</p>}
      {unavailable && (
        <p role="status">
          {msg("Catalog unavailable. Installed languages still work.")}{" "}
          <button
            type="button"
            className="underline"
            onClick={() => setAttempt((n) => n + 1)}
          >
            {msg("Retry")}
          </button>
        </p>
      )}
      {error && (
        <p role="alert" className="text-danger">
          {msg("Could not change language. Please try again.")}
        </p>
      )}
      <p role="status" className="text-xs text-muted">
        {busy
          ? msg("Applying…")
          : msg(
              "Choosing or downloading a language reloads Organify. Save your changes first.",
            )}
      </p>
    </div>
  );
}
