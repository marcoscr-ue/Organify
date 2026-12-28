import { msg } from "./i18n";
import { Dialog } from "@/components/ui/dialog";
import { useSyncExternalStore, type ReactNode, type RefObject } from "react";
import sidebarLogo from "../../../organify_logo_sidebar_beta.png";
import garland from "./christmas-garland.svg";
import { ReleaseNotes } from "./app-overlays";
import { InterfaceIcon } from "./interface-icon";

const compactViewport = window.matchMedia("(width < 48rem)");

function subscribe(onChange: () => void) {
  compactViewport.addEventListener("change", onChange);
  return () => compactViewport.removeEventListener("change", onChange);
}

function isCompactViewport() {
  return compactViewport.matches;
}

export function useCompactNavigation() {
  return useSyncExternalStore(subscribe, isCompactViewport);
}

export function WorkspaceSidebar({
  compact,
  christmas,
  reduceChristmasMotion,
  cloud,
  drawer,
  children,
  onHome,
  onCollapse,
}: {
  compact: boolean;
  christmas: boolean;
  reduceChristmasMotion: boolean;
  cloud?: ReactNode;
  drawer: RefObject<HTMLDialogElement | null>;
  children: ReactNode;
  onHome: () => void;
  onCollapse: () => void;
}) {
  const sidebar = (
    <aside className="app-sidebar">
      <div className="sidebar-header">
        <button
          type="button"
          onClick={onHome}
          aria-label={msg("Go to Home")}
          className="min-w-0 cursor-pointer rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent md:w-full"
        >
          <span className="relative block w-40 max-w-full md:mb-3 md:w-full md:max-w-53">
            <img
              src={sidebarLogo}
              alt="Organify"
              width={2172}
              height={724}
              className="sidebar-logo h-auto w-full object-contain"
            />
            {christmas && (
              <picture className="pointer-events-none absolute inset-0">
                {!reduceChristmasMotion && (
                  <source
                    media="(prefers-reduced-motion: no-preference)"
                    srcSet={`${garland}#animated`}
                  />
                )}
                <img
                  src={garland}
                  alt=""
                  draggable={false}
                  className="w-full"
                />
              </picture>
            )}
          </span>
        </button>
        {compact && (
          <button
            type="button"
            autoFocus
            aria-label={msg("Close navigation menu")}
            className="nav-link grid size-11 shrink-0 place-items-center p-0"
            onClick={() => drawer.current?.close()}
          >
            <InterfaceIcon name="close" className="size-5" />
          </button>
        )}
      </div>
      <div className="sidebar-sections">{children}</div>
      <div className="sidebar-footer">
        {cloud}
        <ReleaseNotes />
      </div>
    </aside>
  );

  if (!compact) {
    return (
      <>
        {sidebar}
        <button
          type="button"
          aria-label={msg("Collapse sidebar")}
          title={msg("Collapse sidebar")}
          className="sidebar-collapse-toggle"
          onClick={onCollapse}
        >
          <InterfaceIcon name="chevron" className="size-4 rotate-90" />
        </button>
      </>
    );
  }

  return (
    <Dialog
      id="mobile-navigation"
      ref={drawer}
      aria-label={msg("Navigation menu")}
      className="mobile-navigation"
    >
      {sidebar}
    </Dialog>
  );
}
