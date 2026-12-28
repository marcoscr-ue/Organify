import { msg } from "./i18n";
import { useState } from "react";
import {
  letterKey,
  shortcutActions,
  type ShortcutAction,
  type WorkspacePreferences,
} from "./workspace-shortcuts";

export function ShortcutSettings({ bindings, assign }: WorkspacePreferences) {
  const [query, setQuery] = useState("");
  const [recording, setRecording] = useState<ShortcutAction>();
  const actions = shortcutActions.filter(({ label }) =>
    label.toLowerCase().includes(query.trim().toLowerCase()),
  );

  return (
    <div className="grid gap-3">
      <input
        type="search"
        className="field w-full"
        aria-label={msg("Search actions")}
        placeholder={msg("Search actions")}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      <p className="text-xs text-muted">
        {msg(
          "Select a shortcut and press a letter. If already in use, it will be reassigned to the selected action.",
        )}
      </p>
      <p className="text-xs text-muted">
        {msg(
          "Shortcuts act on the task, routine or event under the pointer or with keyboard focus. For recurring events, choose the scope when editing, renaming or deleting.",
        )}
      </p>
      {bindings.save && (
        <p className="text-xs text-muted">
          {msg("To save in the editor, press")} {bindings.save.toUpperCase()}
          {msg(". When typing, use Ctrl +")} {bindings.save.toUpperCase()}{" "}
          {msg("or ⌘ +")} {bindings.save.toUpperCase()}.
        </p>
      )}
      {actions.length ? (
        <ul className="divide-y divide-line">
          {actions.map(({ id, label }) => {
            const key = bindings[id];
            const active = recording === id;
            const value = key?.toUpperCase() ?? msg("Unassigned");
            return (
              <li key={id} className="flex items-center gap-2 py-2 text-sm">
                <span className="min-w-0 flex-1 wrap-anywhere">{label}</span>
                <button
                  type="button"
                  className="topbar-button shrink-0 px-2"
                  aria-label={`${label}, ${active ? msg("press a letter") : value}`}
                  aria-pressed={active}
                  onClick={() => setRecording(active ? undefined : id)}
                  onBlur={() => setRecording(undefined)}
                  onKeyDown={(event) => {
                    if (!active || event.key === "Tab") return;
                    event.preventDefault();
                    if (event.key === "Escape") {
                      setRecording(undefined);
                      return;
                    }
                    if (
                      event.nativeEvent.isComposing ||
                      event.repeat ||
                      event.ctrlKey ||
                      event.altKey ||
                      event.metaKey
                    )
                      return;
                    const letter = letterKey(event.key);
                    if (letter) {
                      assign(id, letter);
                      setRecording(undefined);
                    }
                  }}
                >
                  {active ? (
                    msg("Press a letter")
                  ) : key ? (
                    <kbd>{value}</kbd>
                  ) : (
                    value
                  )}
                </button>
                <button
                  type="button"
                  className="topbar-button size-9 shrink-0 disabled:opacity-40"
                  aria-label={msg("Unassign {0}", label.toLowerCase())}
                  disabled={!key}
                  onClick={() => assign(id, null)}
                >
                  <span aria-hidden="true">×</span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-sm text-muted">{msg("No matching actions.")}</p>
      )}
    </div>
  );
}
