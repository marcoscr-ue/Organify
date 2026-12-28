import { msg } from "./i18n";
import { useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { InterfaceIcon } from "./interface-icon";
import { disablePush, enablePush, getPushState, subscribePush } from "./push";
import { applyUpdate, promptInstall, usePwaState } from "./pwa";

export function usePushState() {
  return useSyncExternalStore(subscribePush, getPushState);
}

function InstallSettings() {
  const { installed, ios, canInstall } = usePwaState();
  if (installed) return null;
  if (canInstall) {
    return (
      <div className="grid gap-2 text-sm">
        <p className="text-muted">
          {msg(
            "Install Organify to work offline and receive background notifications.",
          )}
        </p>
        <Button
          type="button"
          className="justify-self-start"
          onClick={() => void promptInstall()}
        >
          {msg("Install Organify")}
        </Button>
      </div>
    );
  }
  if (ios) {
    return (
      <p className="text-sm text-muted">
        {msg("To install Organify on iPhone or iPad, tap")}{" "}
        <strong>{msg("Share")}</strong> {msg("then")}{" "}
        <strong>{msg("Add to Home Screen")}</strong>
        {msg(". Open from the icon to receive notifications when closed.")}
      </p>
    );
  }
  return null;
}

function PushSettings() {
  const { availability, signedIn, enabled, busy, error } = usePushState();
  if (availability === "native") return null;

  let help: string;
  if (availability === "install-required")
    help = msg(
      "On iPhone and iPad, background notifications require the app on your home screen.",
    );
  else if (availability === "unsupported")
    help = msg("This browser doesn't support push notifications.");
  else if (!signedIn)
    help = msg(
      "Sign in under Account to receive reminders when Organify is closed.",
    );
  else
    help = msg(
      "The server only knows each reminder's time. Notifications show generic text.",
    );

  const canToggle = availability === "available" && signedIn && !busy;
  return (
    <div className="grid gap-1 text-sm">
      <label className="flex items-start gap-2">
        <input
          type="checkbox"
          className="mt-0.5 accent-primary"
          checked={enabled}
          disabled={!canToggle}
          onChange={(event) => {
            // enablePush pide el permiso dentro de este gesto (iOS lo exige).
            if (event.target.checked) void enablePush();
            else void disablePush();
          }}
        />
        {msg("Receive reminders when the app is closed")}
      </label>
      <p className="text-muted">
        {busy ? msg("Setting up push notifications…") : help}
      </p>
      {error && (
        <p role="alert" className="text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

export function PwaSettings() {
  const { web } = usePwaState();
  if (!web) return null;
  return (
    <section className="grid gap-3 border-t border-line pt-4">
      <h4 className="text-sm font-semibold">{msg("App and notifications")}</h4>
      <InstallSettings />
      <PushSettings />
    </section>
  );
}

export function UpdateBanner() {
  const { updateReady } = usePwaState();
  if (!updateReady) return null;
  return (
    <div
      role="status"
      className="fixed bottom-[calc(1rem+env(safe-area-inset-bottom))] left-4 z-40 flex max-w-[calc(100%-2rem)] items-center gap-3 rounded-xl border border-line bg-paper p-3 text-sm shadow-lg"
    >
      <InterfaceIcon name="reset" className="size-4 shrink-0 text-primary" />
      <span>{msg("A new version of Organify is available.")}</span>
      <Button type="button" className="h-8 px-3" onClick={applyUpdate}>
        {msg("Refresh")}
      </Button>
    </div>
  );
}
