import { msg } from "./i18n";
import { useEffect, useState, type RefObject } from "react";
import { Capacitor } from "@capacitor/core";
import { desktopWindow } from "./desktop-windows";

export const shortcutActions = [
  { id: "save", label: msg("Save task, routine or event"), key: "g" },
  { id: "edit", label: msg("Edit task, routine or event"), key: "e" },
  { id: "rename", label: msg("Rename task, routine or event"), key: "r" },
  { id: "delete", label: msg("Delete task, routine or event"), key: "c" },
  { id: "duplicate", label: msg("Duplicate task, routine or event"), key: "d" },
  { id: "mark", label: msg("Select or deselect task"), key: "m" },
  { id: "tag", label: msg("Label task"), key: "t" },
  { id: "create", label: msg("Create task, routine or event"), key: "n" },
  { id: "sidebar", label: msg("Open or close sidebar"), key: "s" },
] as const;

export type ShortcutAction = (typeof shortcutActions)[number]["id"];
export type ShortcutBindings = Record<ShortcutAction, string | null>;
const shortcutsKey = "organify.workspace-shortcuts";
const swipeKey = "organify.swipe-to-delete";
const mobilePointer = "(hover: none) and (pointer: coarse)";

export function letterKey(key: string) {
  const letter = key.toLowerCase();
  return /^\p{L}$/u.test(letter) ? letter : undefined;
}

export function remapShortcut(
  bindings: ShortcutBindings,
  action: ShortcutAction,
  key: string | null,
): ShortcutBindings {
  const next = { ...bindings, [action]: key };
  if (key) {
    for (const { id } of shortcutActions) {
      if (id !== action && next[id] === key) next[id] = null;
    }
  }
  return next;
}

export function readShortcuts(): ShortcutBindings {
  let saved: Partial<ShortcutBindings> | null = null;
  try {
    saved = JSON.parse(localStorage.getItem(shortcutsKey) ?? "null");
  } catch {
    // Fall back to the defaults if the saved preferences cannot be read.
  }
  if (!saved || typeof saved !== "object" || Array.isArray(saved)) saved = null;
  if (saved && !("duplicate" in saved) && saved.delete === "d") {
    saved = { ...saved };
    delete saved.delete;
  }
  const bindings: ShortcutBindings = {
    save: null,
    edit: null,
    rename: null,
    delete: null,
    duplicate: null,
    mark: null,
    tag: null,
    create: null,
    sidebar: null,
  };
  // Preserve explicit assignments when a release introduces a new default key.
  const claimed = new Set<string>();
  const actions = [...shortcutActions].sort(
    (a, b) =>
      Number(typeof saved?.[b.id] === "string") -
      Number(typeof saved?.[a.id] === "string"),
  );
  for (const { id, key } of actions) {
    const value = saved?.[id];
    const binding =
      value === null
        ? null
        : (typeof value === "string" && letterKey(value)) || key;
    bindings[id] = binding && !claimed.has(binding) ? binding : null;
    if (binding) claimed.add(binding);
  }
  return bindings;
}

function readSwipe() {
  return localStorage.getItem(swipeKey) === "true";
}

function isMobile() {
  return (
    !desktopWindow &&
    (Capacitor.isNativePlatform() || window.matchMedia(mobilePointer).matches)
  );
}

export function useWorkspacePreferences() {
  const [mobile, setMobile] = useState(isMobile);
  const [bindings, setBindings] = useState(readShortcuts);
  const [swipeToDelete, setSwipeToDelete] = useState(readSwipe);

  useEffect(() => {
    const media = window.matchMedia(mobilePointer);
    const updateMobile = () => setMobile(isMobile());
    function updateStorage(event: StorageEvent) {
      if (event.key === shortcutsKey || event.key === null)
        setBindings(readShortcuts());
      if (event.key === swipeKey || event.key === null)
        setSwipeToDelete(readSwipe());
    }
    media.addEventListener("change", updateMobile);
    window.addEventListener("storage", updateStorage);
    return () => {
      media.removeEventListener("change", updateMobile);
      window.removeEventListener("storage", updateStorage);
    };
  }, []);

  function assign(action: ShortcutAction, key: string | null) {
    const next = remapShortcut(readShortcuts(), action, key);
    localStorage.setItem(shortcutsKey, JSON.stringify(next));
    setBindings(next);
  }

  function changeSwipe(enabled: boolean) {
    localStorage.setItem(swipeKey, String(enabled));
    setSwipeToDelete(enabled);
  }

  const keyboardShortcuts =
    Boolean(desktopWindow) || !Capacitor.isNativePlatform();
  useSaveShortcut(keyboardShortcuts ? bindings.save : null);
  return {
    mobile,
    keyboardShortcuts,
    bindings,
    assign,
    swipeToDelete,
    changeSwipe,
  };
}

export type WorkspacePreferences = ReturnType<typeof useWorkspacePreferences>;

export function shortcutTarget(attribute: string) {
  const selector = `[data-${attribute}-shortcut]`;
  return (
    document.querySelector<HTMLElement>(`${selector}:hover`) ??
    (document.activeElement instanceof HTMLElement
      ? document.activeElement.closest<HTMLElement>(selector)
      : null)
  );
}

function isWriting(target: EventTarget | null) {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      target.closest("input, textarea, select, [role='textbox']"))
  );
}

// Only the active editor can submit. Use its button to preserve validation,
// disabled states and the confirmation steps for recurring events.
function useSaveShortcut(key: string | null) {
  useEffect(() => {
    if (!key) return;
    function save(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.altKey ||
        event.shiftKey ||
        letterKey(event.key) !== key ||
        (!(event.ctrlKey || event.metaKey) && isWriting(event.target))
      )
        return;

      const dialogs = document.querySelectorAll("dialog[open]");
      const dialog =
        (event.target instanceof Element &&
          event.target.closest("dialog[open]")) ||
        (dialogs.length === 1 ? dialogs[0] : null);
      const button = dialog?.querySelector<HTMLButtonElement>(
        "button[data-quick-save]",
      );
      if (!button) return;
      event.preventDefault();
      if (!event.repeat && !button.matches(":disabled")) button.click();
    }
    window.addEventListener("keydown", save);
    return () => window.removeEventListener("keydown", save);
  }, [key]);
}

export function useWorkspaceShortcuts(
  bindings: ShortcutBindings | undefined,
  run: (action: Exclude<ShortcutAction, "save">) => boolean | void,
  allowedDialog?: RefObject<HTMLDialogElement | null>,
) {
  useEffect(() => {
    if (!bindings) return;
    function handleKey(event: KeyboardEvent) {
      const target = event.target;
      if (
        event.defaultPrevented ||
        event.repeat ||
        event.isComposing ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.shiftKey ||
        isWriting(target) ||
        Array.from(document.querySelectorAll("dialog[open]")).some(
          (dialog) => dialog !== allowedDialog?.current,
        )
      )
        return;

      const key = letterKey(event.key);
      const action = shortcutActions.find(({ id }) => key === bindings?.[id]);
      if (action && action.id !== "save" && run(action.id))
        event.preventDefault();
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [bindings, run, allowedDialog]);
}
