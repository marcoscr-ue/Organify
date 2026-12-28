import { msg } from "./i18n";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { appearanceChanges, type Appearance } from "@organify/core";
import type { TaskRepositories } from "@organify/storage";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { CloseDialogButton } from "./app-overlays";
import { AppearanceFields } from "./appearance-fields";

export function useWorkspaceAppearance(repositories: TaskRepositories) {
  const [read, setRead] = useState<{
    repositories: TaskRepositories;
    appearance?: Appearance;
    error?: boolean;
  }>();
  useEffect(
    () =>
      repositories.workspace.subscribe(
        (appearance) => setRead({ repositories, appearance }),
        () => setRead({ repositories, error: true }),
      ),
    [repositories],
  );
  return read?.repositories === repositories ? read : undefined;
}

export function WorkspaceAppearanceDialog({
  name,
  initial,
  save,
  close,
}: {
  name: string;
  initial: Appearance;
  save: (changes: Appearance) => Promise<void>;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [baseline] = useState(initial);
  const [value, setValue] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  useLayoutEffect(() => {
    const modal = dialog.current;
    modal?.showModal();
    return () => modal?.close();
  }, []);
  return (
    <Dialog
      ref={dialog}
      aria-labelledby={titleId}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[min(28rem,calc(100%-2rem))] overflow-y-auto rounded-xl border border-line bg-paper p-5 text-foreground shadow-xl backdrop:bg-black/35"
      onCancel={(event) => {
        event.preventDefault();
        if (!saving) close();
      }}
    >
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 id={titleId} className="min-w-0 break-words text-lg font-semibold">
          {msg("Customize “{0}”", name)}
        </h2>
        <CloseDialogButton onClick={close} disabled={saving} />
      </div>
      <form
        className="grid gap-4"
        onSubmit={async (event) => {
          event.preventDefault();
          if (saving) return;
          setSaving(true);
          setError("");
          try {
            await save(appearanceChanges(value, baseline));
            close();
          } catch (cause) {
            setError(
              cause instanceof Error
                ? cause.message
                : msg("Could not save workspace."),
            );
            setSaving(false);
          }
        }}
      >
        <AppearanceFields
          value={value}
          onChange={setValue}
          disabled={saving}
          fallback="workspace"
        />
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button
            type="button"
            className="border border-line bg-paper text-foreground hover:bg-panel"
            disabled={saving}
            onClick={close}
          >
            {msg("Cancel")}
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? msg("Saving…") : msg("Save")}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
