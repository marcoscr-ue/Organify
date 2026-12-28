import { msg } from "./i18n";
import type { ViewPreferences } from "./view-preferences";

export function CardSettings({
  preferences,
}: {
  preferences: ViewPreferences;
}) {
  return (
    <fieldset className="grid min-w-0 gap-4 border-t border-line pt-4">
      <legend className="pt-4 font-medium">{msg("Home cards")}</legend>
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          className="mt-0.5 accent-primary"
          checked={preferences.showProjectTaskCounts}
          onChange={(event) =>
            preferences.save({ showProjectTaskCounts: event.target.checked })
          }
        />
        <span>
          {msg("Show total and pending tasks on project cards")}
          <span className="mt-1 block text-xs text-muted">
            {msg(
              "Add a line to the bottom of each card, even when the project has a description.",
            )}
          </span>
        </span>
      </label>
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          className="mt-0.5 accent-primary"
          checked={preferences.autoScrollDescriptions}
          onChange={(event) =>
            preferences.save({ autoScrollDescriptions: event.target.checked })
          }
        />
        <span>
          {msg("Auto-scroll long descriptions")}
          <span className="mt-1 block text-xs text-muted">
            {msg(
              "Text scrolls slowly, pauses for three seconds at the end and starts again. Respects reduced motion settings.",
            )}
          </span>
        </span>
      </label>
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          className="mt-0.5 accent-primary"
          checked={preferences.cleanWorkspaceCovers}
          onChange={(event) =>
            preferences.save({ cleanWorkspaceCovers: event.target.checked })
          }
        />
        <span>
          {msg("Hide badges on workspace covers")}
          <span className="mt-1 block text-xs text-muted">
            {msg(
              "Hide “Only you”, ownership and “Active”. The active workspace keeps its purple check. Other checks appear on hover or keyboard focus. You can also activate a workspace from its menu.",
            )}
          </span>
        </span>
      </label>
    </fieldset>
  );
}
