import { LanguagePanel } from "./language-panel";
import { msg, locale } from "./i18n";
import { Dialog } from "@/components/ui/dialog";
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
  type RefObject,
} from "react";
import { Capacitor } from "@capacitor/core";
import { Button } from "@/components/ui/button";
import { appVersion } from "./app-version";
import { readActiveAccount } from "./account-databases";
import {
  automaticNotesEnabled,
  claimUpdateNotes,
  hadInstallation,
  releaseForVersion,
  setAutomaticNotes,
  subscribeToAutomaticNotes,
} from "./startup-notes";
import { rememberGreeting, shouldGreet } from "./christmas";
import worldBanner from "./world-banner.svg";
import christmasBanner from "./christmas-banner.svg";
import {
  DesktopPreference,
  ExperimentalUpdates,
  desktopWindow,
} from "./desktop-windows";
import { InterfaceIcon } from "./interface-icon";
import { CardSettings } from "./card-settings";
import { PwaSettings } from "./pwa-settings";
import { ShortcutSettings } from "./shortcut-settings";
import type { SyncStatus } from "./sync-settings";
import { quotaMessages } from "./sync-connection";
import type { WorkspacePreferences } from "./workspace-shortcuts";
import {
  fontSizes,
  workspaceViews,
  supportsFontSize,
  type ViewPreferences,
} from "./view-preferences";

import { releases, type Release } from "./release-history";

const releaseChangeStyles = {
  new: {
    order: 0,
    label: msg("New!"),
    badge: "bg-danger/10 text-danger",
    dot: "bg-danger",
  },
  updated: {
    order: 1,
    label: msg("Updated"),
    badge: "bg-tint text-accent-ink",
    dot: "bg-accent-ink",
  },
  improved: {
    order: 2,
    label: msg("Improved"),
    badge: "bg-success-tint text-success",
    dot: "bg-success",
  },
};

const releaseDate = new Intl.DateTimeFormat(locale, {
  dateStyle: "long",
  timeZone: "UTC",
});

const iconButtonClass = "topbar-button w-9";

export function CloseDialogButton({
  onClick,
  disabled,
}: {
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={msg("Close")}
      title={msg("Close")}
      onClick={onClick}
      disabled={disabled}
      className="flex size-9 shrink-0 items-center justify-center rounded-md text-muted enabled:hover:bg-panel enabled:hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-50"
    >
      <svg
        aria-hidden="true"
        className="size-5"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      >
        <path d="m6 6 12 12M18 6 6 18" />
      </svg>
    </button>
  );
}

const dialogClass =
  "m-auto max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-xl border border-line bg-paper text-foreground shadow-xl backdrop:bg-black/35";
const dialogHeaderClass =
  "flex items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-6";

export function DeleteConfirmation({
  title,
  children,
  confirmLabel,
  onCancel,
  onConfirm,
}: {
  title: string;
  children: ReactNode;
  confirmLabel: string;
  onCancel: () => void;
  onConfirm: () => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useLayoutEffect(() => {
    const modal = dialog.current;
    modal?.showModal();
    cancelButton.current?.focus();
    return () => modal?.close();
  }, []);

  async function confirm() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await onConfirm();
    } catch {
      setError(msg("Could not finish deleting. Please try again."));
      setBusy(false);
    }
  }

  return (
    <Dialog
      ref={dialog}
      role="alertdialog"
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      className={`${dialogClass} w-[min(28rem,calc(100%-2rem))]`}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onCancel();
      }}
    >
      <div className={dialogHeaderClass}>
        <h2 id={titleId} className="text-lg font-semibold">
          {title}
        </h2>
        <CloseDialogButton onClick={onCancel} disabled={busy} />
      </div>
      <div className="space-y-3 p-5 text-sm">
        <p id={descriptionId} className="wrap-anywhere">
          {children}
        </p>
        {error && (
          <p role="alert" className="text-danger">
            {error}
          </p>
        )}
      </div>
      <div className="flex flex-wrap justify-end gap-2 border-t border-line px-4 py-3 sm:px-6">
        <button
          ref={cancelButton}
          type="button"
          className="nav-link"
          disabled={busy}
          onClick={onCancel}
        >
          {msg("Cancel")}
        </button>
        <Button
          type="button"
          className="gap-1.5 bg-danger-button text-white hover:bg-danger-button/90"
          onClick={() => void confirm()}
          disabled={busy}
        >
          <InterfaceIcon name="trash" />
          {busy ? msg("Deleting…") : confirmLabel}
        </Button>
      </div>
    </Dialog>
  );
}

export function RenameDialog({
  title,
  name,
  close,
  save,
}: {
  title: string;
  name: string;
  close: () => void;
  save: (name: string) => Promise<unknown>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [draft, setDraft] = useState(name);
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
      className={`${dialogClass} w-[min(28rem,calc(100%-2rem))]`}
      onCancel={(event) => {
        event.preventDefault();
        if (!saving) close();
      }}
    >
      <div className={dialogHeaderClass}>
        <h2 id={titleId} className="text-lg font-semibold">
          {title}
        </h2>
        <CloseDialogButton onClick={close} disabled={saving} />
      </div>
      <form
        className="grid gap-4 p-5"
        onSubmit={async (event) => {
          event.preventDefault();
          const next = draft.trim();
          if (!next || saving) return;
          setError("");
          setSaving(true);
          try {
            if (next !== name) await save(next);
            close();
          } catch (cause) {
            setError(
              cause instanceof Error
                ? cause.message
                : msg("Could not save the name."),
            );
            setSaving(false);
          }
        }}
      >
        <label className="grid gap-1 text-sm">
          {msg("Name")}
          <input
            autoFocus
            onFocus={(event) => event.currentTarget.select()}
            className="field"
            value={draft}
            required
            disabled={saving}
            onChange={(event) => setDraft(event.target.value)}
          />
        </label>
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <Button
          type="submit"
          className="justify-self-end"
          disabled={!draft.trim() || saving}
        >
          {msg("Save")}
        </Button>
      </form>
    </Dialog>
  );
}

function AppDialog({
  title,
  label = title,
  tooltip = title,
  trigger,
  triggerClass,
  wide = false,
  dialogRef,
  onClose,
  onOpen,
  children,
}: {
  title: string;
  label?: string;
  tooltip?: string;
  trigger: ReactNode;
  triggerClass: string;
  wide?: boolean;
  dialogRef?: RefObject<HTMLDialogElement | null>;
  onClose?: () => void;
  onOpen?: () => void;
  children: ReactNode;
}) {
  const internalDialog = useRef<HTMLDialogElement>(null);
  const dialog = dialogRef ?? internalDialog;
  const titleId = useId();
  return (
    <>
      <button
        type="button"
        className={triggerClass}
        aria-haspopup="dialog"
        aria-label={label}
        title={tooltip}
        onClick={() => {
          onOpen?.();
          dialog.current?.showModal();
        }}
      >
        {trigger}
      </button>
      <Dialog
        ref={dialog}
        onClose={onClose}
        aria-labelledby={titleId}
        className={`${dialogClass} ${wide ? "w-[min(60rem,calc(100%-1.5rem))]" : "w-[min(32rem,calc(100%-2rem))]"}`}
      >
        <div className={dialogHeaderClass}>
          <h2 id={titleId} className="text-lg font-semibold">
            {title}
          </h2>
          <CloseDialogButton onClick={() => dialog.current?.close()} />
        </div>
        <div className={wide ? "" : "p-5"}>{children}</div>
      </Dialog>
    </>
  );
}

const releaseMonth = new Intl.DateTimeFormat(locale, {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

function ReleaseChanges({ release }: { release: Release }) {
  const changes = release.changes
    .filter(({ windowsOnly }) => !windowsOnly || desktopWindow)
    .sort(
      (a, b) =>
        releaseChangeStyles[a.kind].order - releaseChangeStyles[b.kind].order,
    );

  return (
    <>
      <header className="mb-4 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 className="font-semibold">
          {msg("Version")} {release.label ?? release.version}
        </h3>
        <time className="text-xs text-muted" dateTime={release.date}>
          {releaseDate.format(new Date(release.date))}
        </time>
      </header>
      <ul className="grid text-sm">
        {changes.map(({ kind, text }) => {
          const { label, badge, dot } = releaseChangeStyles[kind];
          return (
            <li
              key={text}
              className="group grid items-start gap-y-1.5 sm:grid-cols-[5rem_1.5rem_minmax(0,1fr)]"
            >
              <span
                className={`w-20 rounded-full px-1 py-0.5 text-center text-xs font-medium ${badge}`}
              >
                {label}
              </span>
              <span
                aria-hidden="true"
                className="relative hidden w-px justify-self-center self-stretch bg-line sm:block"
              >
                <span
                  className={`absolute top-2.5 left-1/2 size-2 -translate-1/2 rounded-full ${dot}`}
                />
              </span>
              <span className="pb-2.5 group-last:pb-0">{msg(text)}</span>
            </li>
          );
        })}
      </ul>
    </>
  );
}

const previousInstallation =
  import.meta.env.PROD && !window.__TAURI__
    ? hadInstallation(readActiveAccount().database)
    : undefined;

export function StartupDialog({
  season,
  reduceMotion,
}: {
  season?: number;
  reduceMotion: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  // Only greet on entry, never in the middle of a session or when changing settings.
  const [entrySeason] = useState(season);
  const [announcement, setAnnouncement] = useState<{
    greeting: boolean;
    notes?: Release;
  }>();
  const [skip, setSkip] = useState(false);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(
    () =>
      reduceMotion ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const carousel = Boolean(announcement?.notes && announcement.greeting);
  const [hidden, setHidden] = useState(() => document.hidden);
  useEffect(() => {
    if (!carousel) return;
    const syncVisibility = () => setHidden(document.hidden);
    syncVisibility();
    document.addEventListener("visibilitychange", syncVisibility);
    return () =>
      document.removeEventListener("visibilitychange", syncVisibility);
  }, [carousel]);

  useEffect(() => {
    const core = window.__TAURI__?.core;
    let active = true;
    let notes: Release | undefined;
    let existing = false;
    const featured = Boolean(releaseForVersion(appVersion())?.banner);

    function present() {
      // Check and mark the version once even if two PWA tabs start together.
      if ((previousInstallation || featured) && navigator.locks) {
        void navigator.locks
          .request("organify-startup-notes", show)
          .catch(() => show());
      } else show();
    }

    function show() {
      if (!active || document.querySelector("dialog[open]")) return;
      document.removeEventListener("close", present, true);
      if (previousInstallation || featured) {
        try {
          notes = claimUpdateNotes(appVersion(), existing) ?? notes;
        } catch (error) {
          console.error(msg("Could not record the current version."), error);
        }
      }
      const greeting = shouldGreet(entrySeason, Boolean(notes));
      if (greeting || notes) setAnnouncement({ greeting, notes });
    }

    async function prepare() {
      if (previousInstallation) {
        existing = await previousInstallation;
        return;
      }
      if (!import.meta.env.PROD || !core) return;
      const pending = await core.invoke("pending_release_notes", {
        dismiss: false,
      });
      if (!active || pending !== true) return;
      if (automaticNotesEnabled()) {
        notes = releaseForVersion(appVersion());
      }
      if (!notes) await core.invoke("pending_release_notes", { dismiss: true });
    }

    void prepare()
      .catch((error: unknown) =>
        console.error(msg("Could not open release notes."), error),
      )
      .then(() => {
        if (!active) return;
        document.addEventListener("close", present, true);
        present();
      });
    return () => {
      active = false;
      document.removeEventListener("close", present, true);
    };
  }, [entrySeason]);

  useLayoutEffect(() => {
    if (!announcement || !dialog.current) return;
    dialog.current.showModal();
    if (announcement.greeting && entrySeason !== undefined)
      rememberGreeting(entrySeason);
  }, [announcement, entrySeason]);

  function acknowledge() {
    setAnnouncement(undefined);
    if (!announcement?.notes) return;
    if (skip) {
      try {
        setAutomaticNotes(false);
      } catch {
        // Closing the dialog still works if storage is full.
      }
    }
    void window.__TAURI__?.core
      .invoke("pending_release_notes", { dismiss: true })
      .catch((error: unknown) =>
        console.error(msg("Could not close release notes."), error),
      );
  }

  if (!announcement) return null;
  const { greeting, notes } = announcement;
  const close = () => dialog.current?.close();
  const slides: { title: string; image?: string; body: ReactNode }[] = [];
  if (notes) {
    slides.push({
      title: notes.banner ? msg(notes.banner.title) : msg("Release notes"),
      image: notes.banner?.artwork === "world" ? worldBanner : undefined,
      body: (
        <>
          <p>
            {msg(
              notes.banner?.summary ??
                notes.changes.find(
                  (change) => !change.windowsOnly || desktopWindow,
                )?.text ??
                "Release notes",
            )}
          </p>
          {notes.banner?.tip && (
            <p className="mt-2 text-muted">{msg(notes.banner.tip)}</p>
          )}
          <details
            key={index}
            className="mt-3 text-left"
            onToggle={(event) => {
              if (event.currentTarget.open) setPaused(true);
            }}
          >
            <summary className="cursor-pointer text-left font-medium text-accent-ink">
              {msg("Version {0}", notes.label ?? notes.version)}
            </summary>
            <div className="mt-3">
              <ReleaseChanges release={notes} />
            </div>
          </details>
        </>
      ),
    });
  }
  if (greeting)
    slides.push({
      title: msg("Happy holidays!"),
      image: christmasBanner,
      body: (
        <p className="mx-auto max-w-sm text-balance">
          {msg(
            "Among all your plans, make time for yourself and the people you love. Thanks for making Organify part of your day.",
          )}
        </p>
      ),
    });

  function select(next: number) {
    setPaused(true);
    setIndex((next + slides.length) % slides.length);
    dialog.current?.scrollTo(0, 0);
  }

  return (
    <Dialog
      ref={dialog}
      aria-labelledby={headingId}
      onClose={acknowledge}
      onKeyDown={(event) => {
        if (!carousel) return;
        if (event.key === "Tab") setPaused(true);
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        event.preventDefault();
        event.stopPropagation();
        select(index + (event.key === "ArrowRight" ? 1 : -1));
      }}
      className={`${dialogClass} w-[min(36rem,calc(100%-2rem))]`}
    >
      <div className="relative overflow-clip @container">
        <button
          type="button"
          aria-label={msg("Close")}
          title={msg("Close")}
          onClick={close}
          className="absolute top-1 right-1 z-10 grid size-9 place-items-center rounded-full text-muted hover:text-foreground"
        >
          <span className="grid size-7 place-items-center rounded-full bg-paper shadow-sm">
            <InterfaceIcon name="close" className="size-4" />
          </span>
        </button>
        <div
          className={`flex ${reduceMotion ? "" : "motion-safe:transition-transform motion-safe:duration-500"}`}
          style={{ transform: `translateX(-${index * 100}%)` }}
          aria-live={paused ? "polite" : "off"}
        >
          {slides.map(({ title, image, body }, i) => (
            <section
              key={title}
              inert={i !== index}
              className="flex w-full shrink-0 flex-col"
            >
              {image ? (
                <img
                  src={image}
                  alt=""
                  width={960}
                  height={carousel || notes ? 300 : 384}
                  className={`w-full object-cover ${notes ? "aspect-[20/7]" : ""}`}
                />
              ) : (
                <div className="flex aspect-[20/7] items-center justify-center bg-linear-to-br from-indigo-950 to-violet-600 px-12 text-center text-lg font-bold text-white">
                  Organify · {notes?.label ?? notes?.version}
                </div>
              )}
              <div className="my-auto px-5 pt-4 pb-3 text-center text-sm leading-relaxed text-pretty">
                <h2
                  id={i === index ? headingId : undefined}
                  className="mb-2 text-xl font-extrabold tracking-tight text-accent-ink"
                >
                  {title}
                </h2>
                {body}
              </div>
            </section>
          ))}
        </div>
        {carousel && (
          <div className="flex items-center justify-center pb-2">
            {([-1, 1] as const).map((direction) => (
              <button
                type="button"
                key={direction}
                aria-label={
                  direction < 0
                    ? msg("Previous announcement")
                    : msg("Next announcement")
                }
                onClick={() => select(index + direction)}
                className={`group absolute bottom-2 grid size-9 place-items-center rounded-full text-accent-ink @min-[410px]:bottom-auto @min-[410px]:top-[17.5cqw] @min-[410px]:-translate-y-1/2 ${direction < 0 ? "left-2" : "right-2"}`}
              >
                <span className="grid size-7 place-items-center rounded-full bg-paper/95 shadow-sm group-hover:bg-paper">
                  <InterfaceIcon
                    name="chevron"
                    className={`size-4 ${direction < 0 ? "rotate-90" : "-rotate-90"}`}
                  />
                </span>
              </button>
            ))}
            {slides.map(({ title }, i) => (
              <button
                type="button"
                key={title}
                aria-label={title}
                aria-current={index === i ? "true" : undefined}
                onClick={() => select(i)}
                className="grid h-8 min-w-8 place-items-center rounded-full px-1 hover:bg-panel"
              >
                {index === i ? (
                  <span className="h-2 w-8 overflow-hidden rounded-full bg-primary/25">
                    <span
                      className="block h-full origin-left animate-[announcement-progress_8s_linear_forwards] rounded-full bg-primary"
                      style={{
                        animationPlayState:
                          paused || hidden ? "paused" : "running",
                      }}
                      onAnimationEnd={() => setIndex((i + 1) % slides.length)}
                    />
                  </span>
                ) : (
                  <span className="size-2 rounded-full bg-muted/50" />
                )}
              </button>
            ))}
            <button
              type="button"
              aria-label={
                paused ? msg("Resume carousel") : msg("Pause carousel")
              }
              onClick={() => setPaused(!paused)}
              className="grid size-8 place-items-center rounded-full text-muted @min-[410px]:absolute @min-[410px]:right-4 hover:bg-panel"
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 16 16"
                className="size-4 fill-current"
              >
                <path
                  d={paused ? "M4 2v12l10-6Z" : "M3 2h3v12H3zM10 2h3v12h-3z"}
                />
              </svg>
            </button>
          </div>
        )}
      </div>
      {notes ? (
        <div className="sticky bottom-0 flex items-center justify-between gap-3 border-t border-line bg-paper px-4 py-3 sm:px-5">
          <label className="flex items-center gap-2 text-sm text-muted">
            <input
              type="checkbox"
              className="accent-primary"
              checked={skip}
              onChange={(event) => setSkip(event.target.checked)}
            />
            {msg("Hide automatic release notes")}
          </label>
          <Button type="button" className="shrink-0" onClick={close}>
            {msg("Close")}
          </Button>
        </div>
      ) : (
        <div className="pb-6 text-center">
          <Button className="min-w-32" onClick={close}>
            {msg("Thank you!")}
          </Button>
        </div>
      )}
    </Dialog>
  );
}

function groupReleasePatches(entries: Release[]) {
  const groups = new Map<string, Release[]>();
  for (const entry of entries) {
    const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(entry.version);
    const key = match ? `${match[1]}.${match[2]}` : entry.version;
    groups.set(key, [...(groups.get(key) ?? []), entry]);
  }

  return [...groups].map(([key, versions]) => {
    const [major, minor] = key.split(".");
    const highestPatch = Math.max(
      ...versions.map((entry) => Number(entry.version.split(".")[2]) || 0),
    );
    return {
      key,
      entries: versions,
      label:
        versions.length > 1
          ? `${major}.${minor}.0-${major}.${minor}.${highestPatch}`
          : (versions[0].label ?? versions[0].version),
    };
  });
}

export function ReleaseNotes() {
  const desktop = Boolean(window.__TAURI__);
  const platform = desktop
    ? "Rust"
    : Capacitor.isNativePlatform()
      ? "Capacitor"
      : "PWA";
  const currentVersion = appVersion();
  const platformReleases = releases.filter(
    (entry) => desktop || !entry.windowsOnly,
  );
  const displayVersion = platformReleases.find(
    (entry) => entry.version === currentVersion,
  )?.label;
  const versionLabel = msg(
    "Version {0}",
    displayVersion ?? `${platform}++${currentVersion}`,
  );
  const releasesByMonth = new Map<string, Release[]>();
  for (const release of platformReleases) {
    const key = release.date.slice(0, 7);
    const entries = releasesByMonth.get(key) ?? [];
    entries.push(release);
    releasesByMonth.set(key, entries);
  }
  const history = useRef<HTMLDivElement>(null);
  const versionNav = useRef<HTMLElement>(null);
  const [activeVersion, setActiveVersion] = useState<string>(
    platformReleases[0].version,
  );

  useEffect(() => {
    const nav = versionNav.current;
    let button = nav?.querySelector<HTMLElement>(
      `[data-release-version="${activeVersion}"]`,
    );
    if (!nav || !button) return;
    const group = button.closest("details");
    if (group && !group.open) button = group.querySelector("summary") ?? button;
    const bounds = nav.getBoundingClientRect();
    const target = button.getBoundingClientRect();
    if (target.top < bounds.top) nav.scrollTop -= bounds.top - target.top + 8;
    else if (target.bottom > bounds.bottom)
      nav.scrollTop += target.bottom - bounds.bottom + 8;
  }, [activeVersion]);

  function updateActiveVersion() {
    const list = history.current;
    if (!list?.clientHeight) return;
    const sections = Array.from(
      list.querySelectorAll<HTMLElement>("[data-version]"),
    );
    const nearTop = list.scrollTop + 12;
    const section =
      list.scrollTop > 0 &&
      list.scrollTop + list.clientHeight >= list.scrollHeight - 1
        ? sections.at(-1)
        : sections.reverse().find((entry) => entry.offsetTop <= nearTop);
    if (section?.dataset.version) setActiveVersion(section.dataset.version);
  }

  function scrollToVersion(target: string) {
    const list = history.current;
    const section = list?.querySelector<HTMLElement>(
      `[data-version="${target}"]`,
    );
    if (list && section) list.scrollTop = section.offsetTop;
    setActiveVersion(target);
  }

  return (
    <>
      <AppDialog
        title={msg("Release notes")}
        label={msg("{0}. View release notes", versionLabel)}
        trigger={
          <>
            <span
              aria-hidden="true"
              className="size-2 shrink-0 rounded-full bg-emerald-600"
            />
            {versionLabel}
            <span aria-hidden="true" className="ml-auto">
              ?
            </span>
          </>
        }
        triggerClass="nav-link flex w-full items-center gap-2 text-xs"
        wide
      >
        <div className="grid h-[min(36rem,calc(100dvh-6rem))] min-h-0 grid-cols-[minmax(5rem,26%)_minmax(0,1fr)]">
          <nav
            ref={versionNav}
            aria-label={msg("Versions by month")}
            className="release-version-nav overflow-y-auto overscroll-contain border-r border-line bg-panel px-2 py-3 sm:p-4"
          >
            {[...releasesByMonth].map(([key, entries]) => (
              <section key={key} className="mb-4 grid gap-1">
                <h3 className="px-1 py-1 text-xs font-semibold text-muted">
                  {releaseMonth.format(new Date(entries[0].date))}
                </h3>
                {groupReleasePatches(entries).map((group) =>
                  group.entries.length === 1 ? (
                    <button
                      key={group.key}
                      data-release-version={group.entries[0].version}
                      type="button"
                      className="nav-link w-full px-2 text-xs"
                      aria-current={
                        activeVersion === group.entries[0].version
                          ? "true"
                          : undefined
                      }
                      onClick={() => scrollToVersion(group.entries[0].version)}
                    >
                      {group.label}
                    </button>
                  ) : (
                    <details key={group.key} className="release-version-group">
                      <summary
                        className="release-range-summary nav-link flex w-full items-center justify-between gap-1 px-2 text-xs"
                        aria-current={
                          group.entries.some(
                            (entry) => entry.version === activeVersion,
                          )
                            ? "true"
                            : undefined
                        }
                      >
                        <span className="truncate">{group.label}</span>
                        <InterfaceIcon
                          name="chevron"
                          className="release-range-chevron size-3 shrink-0"
                        />
                      </summary>
                      <div className="grid gap-1 pl-2">
                        {group.entries.map((entry) => (
                          <button
                            key={entry.version}
                            data-release-version={entry.version}
                            type="button"
                            className="nav-link w-full px-2 text-xs"
                            aria-current={
                              activeVersion === entry.version
                                ? "true"
                                : undefined
                            }
                            onClick={() => scrollToVersion(entry.version)}
                          >
                            {entry.label ?? entry.version}
                          </button>
                        ))}
                      </div>
                    </details>
                  ),
                )}
              </section>
            ))}
          </nav>
          <div
            ref={history}
            onScroll={updateActiveVersion}
            tabIndex={0}
            role="region"
            aria-label={msg("Change history")}
            className="relative overflow-y-auto overscroll-contain focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-primary"
          >
            {platformReleases.map((release) => (
              <article
                key={release.version}
                data-version={release.version}
                className="border-b border-line p-4 last:min-h-full last:border-b-0 sm:p-6"
              >
                <ReleaseChanges release={release} />
              </article>
            ))}
          </div>
        </div>
      </AppDialog>
    </>
  );
}

const syncStatusLabel: Record<SyncStatus, string> = {
  ...quotaMessages,
  inactive: msg("Sync inactive"),
  pending: msg("Connecting to sync"),
  synced: msg("Up to date"),
  error: msg("Sync problem"),
};

function SyncBadge({ status }: { status: SyncStatus }) {
  return (
    <svg
      aria-hidden="true"
      className={`absolute -bottom-1 -right-1 size-3.5 rounded-full ring-1 ring-paper ${
        status === "synced"
          ? "bg-emerald-700 text-white"
          : status === "error" || status in quotaMessages
            ? "bg-red-700 text-white"
            : "bg-paper text-muted"
      }`}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {status === "synced" ? (
        <path d="m4 8 2.5 2.5L12 5" />
      ) : status === "error" || status in quotaMessages ? (
        <path d="M8 4.5v4m0 2.8h.01" />
      ) : (
        <path d="m3 3 10 10M7 4.5a9 9 0 0 1 7 2m-12 0 2-1.2M4 9a6 6 0 0 1 2.3-1.2m3.7 0L12 9m-6 2.4a3 3 0 0 1 3.5-.4M8 13h.01" />
      )}
    </svg>
  );
}

export type SettingsSection =
  "general" | "shortcuts" | "transfer" | "advanced" | "cloud";

function AutomaticNotesSetting() {
  const enabled = useSyncExternalStore(
    subscribeToAutomaticNotes,
    automaticNotesEnabled,
  );
  const [failed, setFailed] = useState(false);
  return (
    <label className="flex items-start gap-2 text-sm">
      <input
        type="checkbox"
        className="mt-0.5 accent-primary"
        checked={enabled}
        onChange={(event) => {
          try {
            setAutomaticNotes(event.target.checked);
            setFailed(false);
          } catch {
            setFailed(true);
          }
        }}
      />
      <span>
        {msg("Show release notes automatically")}
        <span className="mt-1 block text-xs text-muted">
          {msg(
            "See what's new the first time you open Organify after each update on this device.",
          )}
        </span>
        {failed && (
          <span role="alert" className="block text-xs text-danger">
            {msg("Could not save this preference.")}
          </span>
        )}
      </span>
    </label>
  );
}

export function AppControls({
  settings,
  setSettings,
  cloudPanel,
  syncStatus,
  syncSettings,
  accountDialog,
  darkMode,
  onThemeChange,
  preferences,
  viewPreferences,
  dialogRef,
  dataTransfer,
}: {
  settings: SettingsSection;
  setSettings: (section: SettingsSection) => void;
  cloudPanel: ReactNode;
  syncStatus: SyncStatus;
  syncSettings: ReactNode;
  accountDialog?: RefObject<HTMLDialogElement | null>;
  darkMode: boolean;
  onThemeChange: (dark: boolean) => void;
  preferences: WorkspacePreferences;
  viewPreferences: ViewPreferences;
  dialogRef?: RefObject<HTMLDialogElement | null>;
  dataTransfer: ReactNode;
}) {
  const panel = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    panel.current?.scrollTo(0, 0);
  }, [settings]);
  const sections = [
    { id: "general", label: msg("General"), visible: true },
    {
      id: "shortcuts",
      label: msg("Keyboard shortcuts"),
      visible: preferences.keyboardShortcuts,
    },
    { id: "cloud", label: msg("Cloud and sync"), visible: true },
    { id: "transfer", label: msg("Import and export"), visible: true },
    { id: "advanced", label: msg("Advanced"), visible: true },
  ] as const;
  const [languages, setLanguages] = useState(false);
  const accountLabel = msg("Account. {0}", syncStatusLabel[syncStatus]);
  return (
    <>
      <AppDialog
        title={msg("Language")}
        onOpen={() => setLanguages(true)}
        onClose={() => setLanguages(false)}
        triggerClass={iconButtonClass}
        trigger={<InterfaceIcon name="globe" className="size-4.5" />}
      >
        {languages && <LanguagePanel />}
      </AppDialog>
      <AppDialog
        title={msg("Settings")}
        onClose={() => {
          if (settings === "cloud") setSettings("general");
        }}
        wide
        triggerClass={iconButtonClass}
        dialogRef={dialogRef}
        trigger={
          <svg
            aria-hidden="true"
            className="size-5"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path
              d="m9 3-.5 2.1-1.8 1-2.1-.6-2 3.5 1.6 1.5v2l-1.6 1.5 2 3.5 2.1-.6 1.8 1 .5 2.1h4l.5-2.1 1.8-1 2.1.6 2-3.5-1.6-1.5v-2l1.6-1.5-2-3.5-2.1.6-1.8-1L13 3z"
              transform="translate(1 0.5)"
            />
            <circle cx="12" cy="12" r="3" />
          </svg>
        }
      >
        <div className="grid h-[min(40rem,calc(100dvh-6rem))] min-h-0 grid-rows-[auto_minmax(0,1fr)] sm:h-[min(32rem,calc(100dvh-6rem))] sm:grid-cols-[minmax(5rem,26%)_minmax(0,1fr)] sm:grid-rows-1">
          <nav
            aria-label={msg("Settings sections")}
            className="flex flex-wrap gap-1 overflow-y-auto border-b border-line bg-panel p-2 sm:block sm:space-y-1 sm:border-r sm:border-b-0 sm:p-4"
          >
            {sections
              .filter(({ visible }) => visible)
              .map(({ id, label }) => (
                <button
                  key={id}
                  type="button"
                  className="nav-link px-2 text-xs sm:w-full sm:px-3 sm:text-sm"
                  aria-current={settings === id || undefined}
                  onClick={() => setSettings(id)}
                >
                  {label}
                </button>
              ))}
          </nav>
          <div
            ref={panel}
            className="min-w-0 overflow-y-auto overscroll-contain p-4 sm:p-6"
          >
            <h3 className="mb-4 text-lg font-semibold">
              {sections.find(({ id }) => id === settings)?.label}
            </h3>
            {settings === "shortcuts" && <ShortcutSettings {...preferences} />}
            {settings === "cloud" && cloudPanel}
            <div hidden={settings !== "transfer"}>{dataTransfer}</div>
            {settings === "advanced" &&
              (desktopWindow ? (
                <ExperimentalUpdates />
              ) : (
                <p className="text-sm text-muted">
                  {msg("Experimental updates are available on Windows.")}
                </p>
              ))}
            {settings === "general" && (
              <div className="grid gap-4">
                <label className="flex items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="mt-0.5 accent-primary"
                    checked={viewPreferences.backToTop}
                    onChange={(event) =>
                      viewPreferences.save({ backToTop: event.target.checked })
                    }
                  />
                  {msg("Show floating back-to-top button")}
                </label>
                <AutomaticNotesSetting />
                <fieldset className="grid gap-3 rounded-xl border border-line p-4 text-sm">
                  <legend className="px-1 font-semibold">
                    {msg("Tasks and confirmations")}
                  </legend>
                  <label className="flex items-start gap-2">
                    <input
                      type="checkbox"
                      className="mt-0.5 accent-primary"
                      checked={viewPreferences.detectDates}
                      onChange={(e) =>
                        viewPreferences.save({ detectDates: e.target.checked })
                      }
                    />
                    <span>
                      {msg("Detect dates in quick capture")}
                      <span className="mt-1 block text-xs text-muted">
                        {msg(
                          "In the list, board and calendar, “Call tomorrow at 10:00” creates “Call” for that time. Words like “night” can also set a date. Turn this off to keep the full title.",
                        )}
                      </span>
                    </span>
                  </label>
                  <label className="flex items-start gap-2">
                    <input
                      type="checkbox"
                      className="mt-0.5 accent-primary"
                      checked={viewPreferences.hideTaskTags}
                      onChange={(e) =>
                        viewPreferences.save({ hideTaskTags: e.target.checked })
                      }
                    />
                    <span>
                      {msg("Hide task labels")}
                      <span className="mt-1 block text-xs text-muted">
                        {msg("You can still edit and filter by label.")}
                      </span>
                    </span>
                  </label>
                  <label className="flex items-start gap-2">
                    <input
                      type="checkbox"
                      className="mt-0.5 accent-primary"
                      checked={viewPreferences.hideCalendarWorkspaceNames}
                      onChange={(e) =>
                        viewPreferences.save({
                          hideCalendarWorkspaceNames: e.target.checked,
                        })
                      }
                    />
                    <span>
                      {msg("Hide workspace names in the calendar")}
                      <span className="mt-1 block text-xs text-muted">
                        {msg(
                          "Applies to tasks and events in “All workspaces”.",
                        )}
                      </span>
                    </span>
                  </label>
                  <label className="flex items-start gap-2">
                    <input
                      type="checkbox"
                      className="mt-0.5 accent-primary"
                      checked={viewPreferences.showConfirmations}
                      onChange={(e) =>
                        viewPreferences.save({
                          showConfirmations: e.target.checked,
                        })
                      }
                    />
                    <span>
                      {msg("Show pop-up confirmations")}
                      <span className="mt-1 block text-xs text-muted">
                        {msg("Errors and reminders always appear.")}
                      </span>
                    </span>
                  </label>
                </fieldset>
                <label className="flex items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="mt-0.5 accent-primary"
                    checked={viewPreferences.editAfterCreate}
                    onChange={(event) =>
                      viewPreferences.save({
                        editAfterCreate: event.currentTarget.checked,
                      })
                    }
                  />
                  <span>
                    {msg("Open editor after creation")}
                    <span className="mt-1 block text-xs text-muted">
                      {msg(
                        "Start editing after creating a task, routine or event.",
                      )}
                    </span>
                  </span>
                </label>
                <label className="flex items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="mt-0.5 accent-primary"
                    checked={viewPreferences.autoSaveNotes}
                    onChange={(event) =>
                      viewPreferences.save({
                        autoSaveNotes: event.target.checked,
                      })
                    }
                  />
                  <span>
                    {msg("Save task notes as you type")}
                    <span className="mt-1 block text-xs text-muted">
                      {msg(
                        "By default, Save also saves the description and Cancel discards its changes. Turn this on to save the description as you type. Cancel will only discard other changes.",
                      )}
                    </span>
                  </span>
                </label>
                <label className="grid gap-1 text-sm">
                  {msg("Theme")}
                  <select
                    className="field"
                    value={darkMode ? "dark" : "light"}
                    onChange={(event) =>
                      onThemeChange(event.target.value === "dark")
                    }
                  >
                    <option value="light">{msg("Light mode")}</option>
                    <option value="dark">{msg("Dark mode")}</option>
                  </select>
                </label>
                <label className="flex items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="mt-0.5 accent-primary"
                    checked={viewPreferences.christmasDecorations}
                    onChange={(event) =>
                      viewPreferences.save({
                        christmasDecorations: event.target.checked,
                      })
                    }
                  />
                  <span>
                    {msg("Christmas decorations")}
                    <span className="mt-1 block text-xs text-muted">
                      {msg(
                        "From December 15 to January 13, show lights on the logo and snow in the header on this device.",
                      )}
                    </span>
                  </span>
                </label>
                <label className="ml-5 flex items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="mt-0.5 accent-primary"
                    checked={viewPreferences.reduceChristmasMotion}
                    disabled={!viewPreferences.christmasDecorations}
                    onChange={(event) =>
                      viewPreferences.save({
                        reduceChristmasMotion: event.target.checked,
                      })
                    }
                  />
                  <span>
                    {msg("Reduce motion")}
                    <span className="mt-1 block text-xs text-muted">
                      {msg(
                        "Keep the lights and winter scene still. System motion preferences also apply.",
                      )}
                    </span>
                  </span>
                </label>
                <label className="flex items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="mt-0.5 accent-primary"
                    checked={viewPreferences.preserveWorkspaceRoute}
                    onChange={(event) =>
                      viewPreferences.save({
                        preserveWorkspaceRoute: event.target.checked,
                      })
                    }
                  />
                  <span>
                    {msg("Keep the current view when switching workspaces")}
                    <span className="mt-1 block text-xs text-muted">
                      {msg(
                        "When switching from the breadcrumb, keep the section and layout. If viewing a project, open the main section in the new workspace.",
                      )}
                    </span>
                  </span>
                </label>
                <label className="grid gap-1 text-sm">
                  {msg("Default workspace view")}
                  <select
                    className="field"
                    value={viewPreferences.workspaceView}
                    onChange={(event) => {
                      const view = workspaceViews.find(
                        ({ id }) => id === event.target.value,
                      );
                      if (view)
                        viewPreferences.save({ workspaceView: view.id });
                    }}
                  >
                    {workspaceViews.map(({ id, label }) => (
                      <option key={id} value={id}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="mt-0.5 accent-primary"
                    checked={viewPreferences.hideTaskStatus}
                    onChange={(event) =>
                      viewPreferences.save({
                        hideTaskStatus: event.target.checked,
                      })
                    }
                  />
                  {msg("Hide task status icons")}
                </label>
                {supportsFontSize && (
                  <label className="grid gap-1 text-sm">
                    {msg("Font size")}
                    <select
                      className="field"
                      value={viewPreferences.fontSize}
                      onChange={(event) => {
                        const size = fontSizes.find(
                          (value) => value === Number(event.target.value),
                        );
                        if (size) viewPreferences.save({ fontSize: size });
                      }}
                    >
                      {fontSizes.map((size) => (
                        <option key={size} value={size}>
                          {size} %
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {desktopWindow && (
                  <>
                    <DesktopPreference command="maximize_on_startup">
                      {msg("Start maximized")}
                    </DesktopPreference>
                    <label className="flex items-start gap-2 text-sm">
                      <input
                        type="checkbox"
                        className="mt-0.5 accent-primary"
                        checked={viewPreferences.tasksInWindows}
                        onChange={(event) =>
                          viewPreferences.save({
                            tasksInWindows: event.target.checked,
                          })
                        }
                      />
                      {msg("Open tasks in separate windows")}
                    </label>
                    <DesktopPreference command="minimize_on_close">
                      {msg(
                        "Minimize to tray on close to keep receiving reminders",
                      )}
                    </DesktopPreference>
                  </>
                )}
                {preferences.mobile && (
                  <label className="flex items-start gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="mt-0.5 accent-primary"
                      checked={preferences.swipeToDelete}
                      onChange={(event) =>
                        preferences.changeSwipe(event.target.checked)
                      }
                    />
                    {msg("Swipe right to delete tasks in the list")}
                  </label>
                )}
                <CardSettings preferences={viewPreferences} />
                <PwaSettings />
              </div>
            )}
          </div>
        </div>
      </AppDialog>
      <AppDialog
        title={msg("Account")}
        onClose={() => {
          if (settings === "cloud") panel.current?.scrollTo(0, 0);
        }}
        dialogRef={accountDialog}
        label={accountLabel}
        tooltip={accountLabel}
        triggerClass={`${iconButtonClass} topbar-account`}
        trigger={
          <span className="relative inline-flex">
            <svg
              aria-hidden="true"
              className="size-5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="round"
            >
              <circle cx="12" cy="8" r="3.5" />
              <path d="M5 20v-1a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v1" />
            </svg>
            <SyncBadge status={syncStatus} />
          </span>
        }
      >
        {syncSettings}
      </AppDialog>
    </>
  );
}
