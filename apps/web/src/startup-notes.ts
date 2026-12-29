import { releases } from "./release-history";

const versionKey = "organify.last-opened-version";
const skipUpdateNotesKey = "organify.hide-automatic-release-notes";

export function automaticNotesEnabled() {
  return localStorage.getItem(skipUpdateNotesKey) !== "true";
}

export function setAutomaticNotes(enabled: boolean) {
  localStorage.setItem(skipUpdateNotesKey, String(!enabled));
  // The storage event only reaches other tabs.
  window.dispatchEvent(new Event(skipUpdateNotesKey));
}

export function subscribeToAutomaticNotes(update: () => void) {
  window.addEventListener(skipUpdateNotesKey, update);
  window.addEventListener("storage", update);
  return () => {
    window.removeEventListener(skipUpdateNotesKey, update);
    window.removeEventListener("storage", update);
  };
}

// Before 0.23.2 there was no version marker. Check before React opens the
// personal database, otherwise a first installation would look like an update.
export async function hadInstallation(database: string) {
  try {
    if (localStorage.getItem(versionKey) !== null) return true;
    if (typeof indexedDB.databases === "function") {
      return (await indexedDB.databases()).some(
        ({ name }) => name === database,
      );
    }
    return localStorage.getItem("organify.view-preferences") !== null;
  } catch {
    return false;
  }
}

export function releaseForVersion(version: string) {
  return (
    releases.find((entry) => entry.version === version) ??
    releases.find((entry) => entry.version === version.split("-")[0])
  );
}

// Featured banners also welcome new profiles. A stale tab must never move the
// marker backwards, even if it is opened again after an update.
export function claimUpdateNotes(version: string, existing: boolean) {
  const release = releaseForVersion(version);
  if (!release || release.windowsOnly) return;
  const previous = localStorage.getItem(versionKey);
  if (
    previous &&
    previous.localeCompare(release.version, "en", { numeric: true }) >= 0
  )
    return;
  localStorage.setItem(versionKey, release.version);
  if (!previous && !existing && !release.banner) return;
  if (!automaticNotesEnabled()) return;
  if (release.changes.some((change) => !change.windowsOnly)) return release;
}
