import {
  languageStore,
  type LanguageInfo,
  type LanguageFile,
} from "@organify/storage";
import { readActiveAccount } from "./account-databases";
import { hadInstallation } from "./startup-notes";
import { locale, setLanguage } from "./i18n";

const local = "./catalog/v1/";
const productionCatalog = "https://organify-packages.pages.dev/languages/v1/";
function catalogBase(): string {
  const configured = import.meta.env.VITE_LANGUAGE_CATALOG?.trim();
  if (configured) return configured;
  // Pages builds the hosted PWA separately from GitHub Actions.
  return window.location.origin === "https://organify.pages.dev"
    ? productionCatalog
    : local;
}
const maxBytes = 1024 * 1024;
const migrationCache = "organify-language-migration";

export function parseCatalog(value: unknown): LanguageInfo[] {
  if (!Array.isArray(value) || value.length > 100)
    throw new Error("Invalid catalog");
  const codes = new Set(["en"]);
  for (const entry of value) {
    if (
      !entry ||
      typeof entry.code !== "string" ||
      !/^[a-z]{2,3}(-[A-Z]{2})?$/.test(entry.code) ||
      codes.has(entry.code) ||
      typeof entry.name !== "string" ||
      !entry.name.trim() ||
      entry.name.length > 64 ||
      !Number.isSafeInteger(entry.revision) ||
      entry.revision < 1 ||
      !Number.isSafeInteger(entry.bytes) ||
      entry.bytes < 1 ||
      entry.bytes > maxBytes ||
      typeof entry.sha256 !== "string" ||
      !/^[a-f0-9]{64}$/.test(entry.sha256)
    )
      throw new Error("Invalid language");
    codes.add(entry.code);
  }
  return value;
}

function variables(text: string) {
  return (text.match(/\{\d+\}/g) ?? []).sort().join();
}
export async function verify(
  file: LanguageFile,
): Promise<Record<string, string>> {
  parseCatalog([file]);
  const bytes = new TextEncoder().encode(file.contents);
  if (bytes.length !== file.bytes) throw new Error("Invalid length");
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const hash = Array.from(new Uint8Array(digest), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
  if (hash !== file.sha256) throw new Error("Invalid digest");
  const entries = JSON.parse(file.contents);
  if (
    !entries ||
    typeof entries !== "object" ||
    Array.isArray(entries) ||
    !Object.keys(entries).length
  )
    throw new Error("Empty dictionary");
  for (const [key, value] of Object.entries(entries)) {
    if (
      typeof value !== "string" ||
      !value.trim() ||
      variables(key) !== variables(value)
    )
      throw new Error("Invalid translation");
  }
  return entries;
}

async function read(path: string, base: string) {
  const url = new URL(
    path,
    new URL(base.endsWith("/") ? base : base + "/", document.baseURI),
  );
  if (
    base !== local &&
    (!base.startsWith("https://") ||
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.search ||
      url.hash)
  )
    throw new Error("Expected HTTPS");
  const cached =
    base === local && "caches" in window
      ? await caches
          .match(url, { cacheName: migrationCache })
          .catch(() => undefined)
      : undefined;
  const response =
    cached ??
    (await fetch(url, {
      signal: AbortSignal.timeout(6000),
      cache: "no-store",
      credentials: "omit",
      referrerPolicy: "no-referrer",
    }));
  if (!response.ok || Number(response.headers.get("Content-Length")) > maxBytes)
    throw new Error("Language unavailable");
  const contents = (await response.text()).replace(/\r\n/g, "\n");
  if (contents.length > maxBytes) throw new Error("Language too large");
  return contents;
}
export async function catalog(base = catalogBase()) {
  return parseCatalog(JSON.parse(await read("index.json", base)));
}

export async function download(info: LanguageInfo, base = catalogBase()) {
  parseCatalog([info]);
  const file = { ...info, contents: await read(info.code + ".json", base) };
  const translations = await verify(file);
  await languageStore.activate(info.code, file);
  return translations;
}

export async function installedLanguages(): Promise<LanguageInfo[]> {
  return languageStore.files.toArray();
}
export function removeLanguage(code: string) {
  return languageStore.remove(code);
}
export async function activate(code: string) {
  if (code !== "en") {
    const file = await languageStore.files.get(code);
    if (!file) throw new Error("Missing file");
    await verify(file);
  }
  await languageStore.activate(code);
}

async function installSpanish(base: string, currentRevision = 0) {
  const es = (await catalog(base)).find((entry) => entry.code === "es");
  if (!es) throw new Error("Missing Spanish language package");
  if (es.revision <= currentRevision) return;
  setLanguage("es", await download(es, base));
}

export async function initializeLanguage() {
  setLanguage("en");
  try {
    const saved = await languageStore.selected();
    if (saved && saved !== "en") {
      const file = await languageStore.files.get(saved);
      if (file) {
        try {
          setLanguage(saved, await verify(file));
          // Revision 1 predates the English release history. Keep it usable
          // if the bundled migration files aren't available offline yet.
          if (saved === "es" && file.revision === 1)
            await installSpanish(local, file.revision).catch(() => {});
        } catch {
          await languageStore.remove(saved);
        }
      } else await activate("en");
    } else if (!saved) {
      const existing = await hadInstallation(readActiveAccount().database);
      if (existing) {
        // An offline upgrade must not wait for an external server.
        await installSpanish(local);
      } else if (navigator.language.split("-")[0] === "es") {
        const base = catalogBase();
        if (base === local) await installSpanish(local);
        else await installSpanish(base).catch(() => installSpanish(local));
      } else await activate("en");
    }
    if ("caches" in window) void caches.delete(migrationCache).catch(() => {});
  } catch {
    // Keep the preference for a future retry, including offline upgrades.
    setLanguage("en");
  }
  document.documentElement.lang = locale;
}
