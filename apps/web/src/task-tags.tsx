import { msg } from "./i18n";
import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import type { Id, TaskTag } from "@organify/core";
import type { TaskRepositories } from "@organify/storage";
import { Dialog } from "./components/ui/dialog";
import { Button } from "./components/ui/button";
import { InterfaceIcon } from "./interface-icon";

export function BoardDialog({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return createPortal(
    <Dialog
      ref={ref}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      className="board-dialog m-auto max-h-[calc(100dvh-2rem)] w-[min(26rem,calc(100%-2rem))] overflow-y-auto rounded-xl border border-line bg-paper p-5 text-foreground shadow-xl backdrop:bg-black/35"
    >
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold wrap-anywhere" id={id}>
          {title}
        </h2>
        <button
          type="button"
          className="nav-link"
          aria-label={msg("Close")}
          onClick={close}
        >
          <InterfaceIcon name="close" />
        </button>
      </div>
      {children}
    </Dialog>,
    document.body,
  );
}

export function TagIcon({ color }: { color: string }) {
  return (
    <span className="shrink-0" style={{ color }}>
      <InterfaceIcon name="tag" className="size-3.5 stroke-2" />
    </span>
  );
}

export function Tags({
  tags,
  ids,
  dots = false,
}: {
  tags: TaskTag[];
  ids: Id[];
  dots?: boolean;
}) {
  if (!ids.length) return null;
  return (
    <span className="flex flex-wrap gap-1">
      {tags
        .filter((t) => ids.includes(t.id))
        .map((t) => (
          <span
            key={t.id}
            title={t.name}
            style={{
              backgroundColor: dots
                ? t.color
                : "color-mix(in srgb, " + t.color + " 15%, var(--paper))",
            }}
            className={
              dots
                ? "h-2 w-7 rounded-full"
                : "inline-flex max-w-full items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-medium text-foreground"
            }
          >
            {!dots && <TagIcon color={t.color} />}
            <span className={dots ? "sr-only" : "wrap-anywhere"}>{t.name}</span>
          </span>
        ))}
    </span>
  );
}
export type TagProps = { tags: TaskTag[]; store: TaskRepositories["board"] };
export function TagPicker({
  tags,
  store,
  ids,
  change,
  filter = false,
  readOnly = false,
}: TagProps & {
  ids: Id[];
  change: (ids: Id[]) => void;
  filter?: boolean;
  readOnly?: boolean;
}) {
  const [draft, setDraft] = useState<TaskTag>();
  const [removing, setRemoving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const close = () => {
    setDraft(undefined);
    setError("");
    setRemoving(false);
  };
  const start = (tag?: TaskTag) =>
    setDraft(tag ?? { id: "", name: "", color: "#6264d8" });
  async function submit() {
    if (!draft || busy) return;
    setBusy(true);
    try {
      if (removing) {
        await store.removeTag(draft.id);
        change(ids.filter((id) => id !== draft.id));
      } else {
        const id = await store.saveTag({ ...draft, id: draft.id || undefined });
        if (!filter && !draft.id) change([...ids, id]);
      }
      close();
    } catch (e) {
      setError(e instanceof Error ? e.message : msg("Could not save label."));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="grid gap-2 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-1">
        <span className="font-medium">
          {filter ? msg("Task labels") : msg("Labels")}
        </span>
        {!readOnly && (
          <button
            type="button"
            className="nav-link flex items-center gap-1 text-primary"
            onClick={() => start()}
          >
            <InterfaceIcon name="plus" />
            {msg("New label")}
          </button>
        )}
      </div>
      {tags.length > 0 && (
        <div className="flex max-h-52 flex-wrap gap-2 overflow-y-auto py-1">
          {tags.map((tag) => (
            <div
              key={tag.id}
              className="flex max-w-full items-center rounded-lg border border-line"
            >
              <button
                type="button"
                aria-pressed={ids.includes(tag.id)}
                onClick={() =>
                  change(
                    ids.includes(tag.id)
                      ? ids.filter((i) => i !== tag.id)
                      : [...ids, tag.id],
                  )
                }
                className="nav-link flex min-w-0 items-center gap-1.5 px-2"
              >
                <TagIcon color={tag.color} />
                <span className="wrap-anywhere">{tag.name}</span>
                {ids.includes(tag.id) && (
                  <InterfaceIcon name="check" className="size-4 shrink-0" />
                )}
              </button>
              {!readOnly && (
                <button
                  type="button"
                  aria-label={msg("Edit label ") + tag.name}
                  onClick={() => start(tag)}
                  className="nav-link px-2"
                >
                  <InterfaceIcon name="edit" className="size-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      {draft && (
        <BoardDialog
          title={
            removing
              ? msg("Delete label?")
              : draft.id
                ? msg("Edit label")
                : msg("New label")
          }
          close={() => {
            if (!busy) close();
          }}
        >
          <form
            className="grid gap-4 text-sm"
            onSubmit={(e) => {
              e.preventDefault();
              e.stopPropagation();
              void submit();
            }}
          >
            {removing ? (
              <p>
                {msg(
                  "“{0}” will disappear from all tasks in this workspace.",
                  draft.name,
                )}
              </p>
            ) : (
              <>
                <label className="grid gap-1">
                  {msg("Name")}
                  <input
                    className="field"
                    autoFocus
                    maxLength={48}
                    required
                    value={draft.name}
                    onChange={(e) =>
                      setDraft({ ...draft, name: e.target.value })
                    }
                  />
                </label>
                <label className="flex items-center gap-3">
                  <input
                    type="color"
                    className="h-10 w-14 rounded-md border border-line p-1"
                    value={draft.color}
                    onChange={(e) =>
                      setDraft({ ...draft, color: e.target.value })
                    }
                  />
                  {msg("Color")}
                </label>
                <p className="text-xs text-muted">
                  {msg("Labels are saved for the entire workspace.")}
                </p>
              </>
            )}
            {error && (
              <p role="alert" className="text-danger">
                {error}
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              {draft.id && !removing && (
                <button
                  type="button"
                  className="nav-link mr-auto text-danger"
                  onClick={() => setRemoving(true)}
                >
                  {msg("Delete")}
                </button>
              )}
              <button
                type="button"
                className="nav-link"
                disabled={busy}
                onClick={close}
              >
                {msg("Cancel")}
              </button>
              <Button disabled={busy || !draft.name.trim()} type="submit">
                {removing ? msg("Delete label") : msg("Save label")}
              </Button>
            </div>
          </form>
        </BoardDialog>
      )}
    </div>
  );
}
