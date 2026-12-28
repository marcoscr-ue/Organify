import { msg, locale } from "./i18n";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Id, Item } from "@organify/core";
import { Dialog } from "./components/ui/dialog";
import { InterfaceIcon } from "./interface-icon";
import { TagIcon, type TagProps } from "./task-tags";

// Calendar events can be remounted as soon as the menu opens.
export type QuickTagTarget = { id: Id; anchor: DOMRect };

export function QuickTags({
  item,
  anchor,
  tags,
  store,
  save,
  close,
}: TagProps & {
  item: Item;
  anchor: DOMRect;
  save: (ids: Id[]) => Promise<void>;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const listId = useId();
  const [query, setQuery] = useState("");
  const [color, setColor] = useState("#6264d8");
  const [highlight, setHighlight] = useState(0);
  const [changes, setChanges] = useState(new Map<Id, boolean>());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const name = query.trim();
  const term = name.toLocaleLowerCase(locale);
  const matches = tags.filter((tag) =>
    tag.name.toLocaleLowerCase(locale).includes(term),
  );
  const index = Math.min(highlight, matches.length - 1);
  const selected = (id: Id) => changes.get(id) ?? item.tagIds.includes(id);
  const canCreate =
    name && !matches.some((tag) => tag.name.toLocaleLowerCase(locale) === term);

  useLayoutEffect(() => {
    const dialog = ref.current!;
    const bounds = anchor;
    function position() {
      const x = Math.min(
        bounds.left,
        window.innerWidth - dialog.offsetWidth - 8,
      );
      const below = bounds.bottom + 5;
      const above = bounds.top - dialog.offsetHeight - 5;
      const y =
        below + dialog.offsetHeight <= window.innerHeight - 8
          ? below
          : above >= 8
            ? above
            : window.innerHeight - dialog.offsetHeight - 8;
      dialog.style.left = Math.max(8, x) + "px";
      dialog.style.top = Math.max(8, y) + "px";
    }
    dialog.showModal();
    position();
    search.current?.focus({ preventScroll: true });
    const observer = new ResizeObserver(position);
    observer.observe(dialog);
    window.addEventListener("resize", position);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", position);
      dialog.close();
    };
  }, [anchor]);

  function toggle(id: Id) {
    const next = new Map(changes);
    const checked = !selected(id);
    if (checked === item.tagIds.includes(id)) next.delete(id);
    else next.set(id, checked);
    setChanges(next);
  }
  async function create() {
    if (!canCreate || busy) return;
    setBusy(true);
    try {
      const id = await store.saveTag({ name, color });
      setChanges(new Map(changes).set(id, true));
      setQuery("");
      setHighlight(0);
      setError("");
      search.current?.focus();
    } catch (e) {
      setError(e instanceof Error ? e.message : msg("Could not create label."));
    } finally {
      setBusy(false);
    }
  }
  async function finish() {
    if (busy) return;
    if (!changes.size) {
      close();
      return;
    }
    // Merge only explicit choices with the latest snapshot. One write per menu.
    const ids = new Set(item.tagIds);
    for (const [id, checked] of changes) {
      if (checked) ids.add(id);
      else ids.delete(id);
    }
    setBusy(true);
    try {
      await save([...ids]);
      close();
    } catch (e) {
      setError(e instanceof Error ? e.message : msg("Could not save labels."));
      setBusy(false);
    }
  }
  return createPortal(
    <Dialog
      ref={ref}
      aria-label={msg("Label ") + item.title}
      onCancel={(e) => {
        e.preventDefault();
        void finish();
      }}
      className="quick-tags fixed inset-auto m-0 max-h-[calc(100dvh-1rem)] w-[min(18rem,calc(100%-1rem))] overflow-y-auto rounded-xl border border-control-line bg-paper p-2 text-sm text-foreground shadow-lg backdrop:bg-transparent"
    >
      <div className="mb-1 flex items-center gap-2 pl-2">
        <InterfaceIcon name="tag" className="size-4 shrink-0 text-primary" />
        <span
          className="min-w-0 flex-1 truncate font-semibold"
          title={item.title}
        >
          {item.title}
        </span>
        <button
          type="button"
          className="nav-link px-2 text-xs font-semibold text-primary"
          disabled={busy}
          onClick={finish}
        >
          {msg("Ready")}
        </button>
      </div>
      <input
        ref={search}
        className="field w-full"
        role="combobox"
        aria-label={msg("Find or create label")}
        aria-controls={listId}
        aria-expanded="true"
        aria-autocomplete="list"
        aria-activedescendant={index >= 0 ? listId + "-" + index : undefined}
        placeholder={msg("Find or create label")}
        maxLength={48}
        readOnly={busy}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setHighlight(0);
          setError("");
        }}
        onKeyDown={(e) => {
          if (busy || e.nativeEvent.isComposing) return;
          if (e.key === "Enter") {
            e.preventDefault();
            if (matches[index]) toggle(matches[index].id);
            else if (canCreate) void create();
          } else if (
            (e.key === "ArrowDown" || e.key === "ArrowUp") &&
            matches.length
          ) {
            e.preventDefault();
            const next =
              (index + (e.key === "ArrowDown" ? 1 : -1) + matches.length) %
              matches.length;
            setHighlight(next);
            document
              .getElementById(listId + "-" + next)
              ?.scrollIntoView({ block: "nearest" });
          }
        }}
      />
      <div
        role="listbox"
        aria-label={msg("Labels")}
        aria-multiselectable="true"
        id={listId}
        className="mt-1 grid max-h-52 gap-0.5 overflow-y-auto"
      >
        {matches.map((tag, i) => (
          <button
            type="button"
            role="option"
            tabIndex={-1}
            aria-selected={selected(tag.id)}
            key={tag.id}
            id={listId + "-" + i}
            className={
              "nav-link flex min-h-9 items-center gap-2 px-2 " +
              (i === index ? "bg-panel text-foreground" : "")
            }
            disabled={busy}
            onClick={() => {
              toggle(tag.id);
              setHighlight(i);
              search.current?.focus({ preventScroll: true });
            }}
          >
            <TagIcon color={tag.color} />
            <span className="min-w-0 flex-1 wrap-anywhere">{tag.name}</span>
            {selected(tag.id) && (
              <InterfaceIcon
                name="check"
                className="size-4 shrink-0 text-primary"
              />
            )}
          </button>
        ))}
      </div>
      {canCreate && (
        <div className="mt-1 flex items-center gap-1 border-t border-line pt-1">
          <input
            type="color"
            aria-label={msg("Label color")}
            className="size-8 shrink-0 rounded-md border border-line p-0.5"
            value={color}
            disabled={busy}
            onChange={(e) => setColor(e.target.value)}
          />
          <button
            className="nav-link flex min-w-0 items-center gap-1 px-2 text-primary"
            type="button"
            disabled={busy}
            onClick={create}
          >
            <InterfaceIcon name="plus" className="size-4 shrink-0" />
            <span className="truncate">{msg("Create “{0}”", name)}</span>
          </button>
        </div>
      )}
      {!tags.length && !name && (
        <p className="px-2 py-2 text-xs text-muted">
          {msg("Enter a name to create your first label.")}
        </p>
      )}
      {error && (
        <div role="alert" className="px-2 py-1 text-xs text-danger">
          {error}
          <button type="button" className="nav-link" onClick={close}>
            {msg("Discard changes")}
          </button>
        </div>
      )}
    </Dialog>,
    document.body,
  );
}
