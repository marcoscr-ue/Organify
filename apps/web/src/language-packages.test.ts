import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { readFileSync, readdirSync } from "node:fs";
import { afterEach, expect, it, vi } from "vitest";
import { locale, msg, setLanguage } from "./i18n";
import { languageStore } from "@organify/storage";
import {
  catalog as loadCatalog,
  initializeLanguage,
  parseCatalog,
  verify,
} from "./language-packages";
import { parseCapture } from "./quick-capture";
import { releaseNotes, releases } from "./release-history";

const dir = new URL("../../../catalog/languages/v1/", import.meta.url);
const catalog = parseCatalog(
  JSON.parse(
    execFileSync(
      process.execPath,
      [fileURLToPath(new URL("../../build.mjs", dir)), "--manifest"],
      { encoding: "utf8" },
    ),
  ),
);
const info = catalog.find((item) => item.code === "es")!;
function dictionary(code: string) {
  return readFileSync(new URL(code + ".json", dir), "utf8").replace(
    /\r\n/g,
    "\n",
  );
}
const contents = dictionary("es");
afterEach(() => {
  setLanguage("en");
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it.each([
  [
    "https://organify.pages.dev",
    "",
    "https://organify-packages.pages.dev/languages/v1/",
  ],
  [
    "https://organify.pages.dev",
    "https://custom.example.org/v1/",
    "https://custom.example.org/v1/",
  ],
  [
    "https://personal.example.org",
    "",
    "https://personal.example.org/app/catalog/v1/",
  ],
])(
  "resolves the catalog on %s with override %s",
  async (origin, override, expected) => {
    vi.stubEnv("VITE_LANGUAGE_CATALOG", override);
    vi.stubGlobal("window", { location: { origin } });
    vi.stubGlobal("document", { baseURI: origin + "/app/" });
    const fetcher = vi.fn(async () => Response.json(catalog));
    vi.stubGlobal("fetch", fetcher);
    await loadCatalog();
    expect(fetcher).toHaveBeenCalledWith(
      new URL(expected + "index.json"),
      expect.objectContaining({ credentials: "omit" }),
    );
  },
);

it("starts in English and substitutes user input only once", () => {
  expect(locale).toBe("en");
  expect(msg("Open {0}", "{0} $&")).toBe("Open {0} $&");
  setLanguage("es", { "Open {0}": "Abrir {0}" });
  expect(msg("Open {0}", "Comprar pan")).toBe("Abrir Comprar pan");
  expect(msg("Future action")).toBe("Future action");
  expect(msg("constructor")).toBe("constructor");
});
it("verifies the published Spanish package and checks all literal UI messages", async () => {
  const entries = await verify({ ...info, contents });
  const source = new URL("./", import.meta.url);
  const missing = new Set<string>();
  for (const file of readdirSync(source).filter(
    (name) => /\.tsx?$/.test(name) && !name.includes(".test."),
  )) {
    const body = readFileSync(new URL(file, source), "utf8");
    for (const match of body.matchAll(/\bmsg\(\s*("(?:\\.|[^"\\])*")/g)) {
      const key = JSON.parse(match[1]);
      if (!Object.hasOwn(entries, key)) missing.add(key);
    }
  }
  expect([...missing]).toEqual([]);
  setLanguage("es", entries);
  expect(msg("Language")).toBe("Idioma");
  expect(msg("Commands")).toBe("Comandos");
  for (const release of releases) {
    for (const { text } of release.changes) {
      expect(entries[text], release.version + " " + text).toBeTruthy();
      expect(msg(text)).not.toBe(text);
    }
  }
  const first = releases.find((release) => release.version === "0.1.0")!;
  expect(msg(first.changes[0].text)).toBe(
    "Consulta el historial de actualizaciones desde la versión en la barra lateral.",
  );
  expect(releaseNotes(first.version)).toContain(
    "- Click the version number in the sidebar to view the update history.",
  );
  expect(
    msg(
      releases.find((release) => release.version === "0.25.0")!.changes[0].text,
    ),
  ).toContain("español");
});
it("rejects duplicate or unsafe entries, damaged files and mismatched variables", async () => {
  for (const code of ["en", "../es", "es.js", ""]) {
    expect(() => parseCatalog([{ ...info, code }])).toThrow();
  }
  expect(() => parseCatalog([info, info])).toThrow();
  await expect(
    verify({ ...info, contents: contents.replace("Idioma", "Idiomo") }),
  ).rejects.toThrow("digest");
  const invalid = JSON.stringify({ "Open {0}": "Abrir {1}" });
  await expect(
    verify({
      ...info,
      contents: invalid,
      bytes: invalid.length,
      sha256: createHash("sha256").update(invalid).digest("hex"),
    }),
  ).rejects.toThrow("translation");
});
it.each(catalog)("verifies all UI and release keys in $code", async (entry) => {
  const entries = await verify({ ...entry, contents: dictionary(entry.code) });
  expect(Object.keys(entries).sort()).toEqual(
    Object.keys(JSON.parse(contents)).sort(),
  );
  for (const release of releases) {
    if (release.banner) {
      const { title, summary, tip } = release.banner;
      for (const key of [title, summary, tip]) {
        if (key) expect(entries[key], entry.code + " " + key).toBeTruthy();
      }
    }
    for (const { text } of release.changes) {
      if (entry.code !== "en-GB")
        expect(entries[text], release.version + " " + text).not.toBe(text);
    }
  }
});
it.each([
  ["de", "Sprache", "Privat"],
  ["en-GB", "Language", "Personal"],
  ["zh-CN", "语言", "个人"],
  ["fr", "Langue", "Personnel"],
  ["pt-BR", "Idioma", "Pessoal"],
])("reopens installed %s offline", async (code, language, personal) => {
  const entry = catalog.find((item) => item.code === code)!;
  vi.stubGlobal("document", { documentElement: {} });
  vi.stubGlobal("window", {});
  const fetcher = vi.fn().mockRejectedValue(new Error("offline"));
  vi.stubGlobal("fetch", fetcher);
  vi.spyOn(languageStore, "selected").mockResolvedValue(code);
  vi.spyOn(languageStore.files, "get").mockResolvedValue({
    ...entry,
    contents: dictionary(code),
  });
  await initializeLanguage();
  expect(document.documentElement.lang).toBe(code);
  expect(msg("Language")).toBe(language);
  expect(msg("Personal")).toBe(personal);
  if (code === "en-GB") expect(msg("Color")).toBe("Colour");
  expect(fetcher).not.toHaveBeenCalled();
});
it.each([
  ["de", "Anrufen morgen um 10:00", "Anrufen"],
  ["en-GB", "Call tomorrow at 10:00", "Call"],
  ["zh-CN", "明天上午10点 打电话", "打电话"],
  ["en", "Call tomorrow at 10:00", "Call"],
  ["es", "Llamar mañana a las 10:00", "Llamar"],
  ["fr", "Appeler demain à 10:00", "Appeler"],
  ["pt-BR", "Ligar amanhã às 10:00", "Ligar"],
])("detects dates in %s", (code, input, title) => {
  const now = new Date(2026, 10, 15, 11);
  expect(parseCapture(input, true, now, code)).toEqual({
    title,
    start: new Date(2026, 10, 16, 10).toISOString(),
    allDay: false,
  });
});
it("uses the selected English date order in quick capture", () => {
  const now = new Date(2027, 0, 1);
  const input = "Call 04/05/2027";
  expect(parseCapture(input, true, now, "en").start).toBe(
    new Date(2027, 3, 5).toISOString(),
  );
  expect(parseCapture(input, true, now, "en-GB").start).toBe(
    new Date(2027, 4, 4).toISOString(),
  );
});
it.each([
  [undefined, false, "en-US", "en", 0],
  [undefined, true, "en-US", "es", 2],
  [undefined, false, "es-MX", "es", 2],
  ["en", true, "es-MX", "en", 0],
  ["es", true, "en-US", "es", 0],
] as const)(
  "initializes selection %s, existing %s, system %s",
  async (saved, existing, system, expected, requests) => {
    vi.stubEnv(
      "VITE_LANGUAGE_CATALOG",
      "https://packages.example.test/languages/v1",
    );
    const fetcher = vi.fn(
      async (url: URL) =>
        new Response(
          url.pathname.endsWith("/es.json")
            ? contents
            : JSON.stringify(catalog),
        ),
    );
    vi.stubGlobal("document", {
      documentElement: {},
      baseURI: "https://example.test/organify/",
    });
    vi.stubGlobal("window", {});
    vi.stubGlobal("navigator", { language: system });
    vi.stubGlobal("localStorage", {
      getItem: (key: string) =>
        existing && key === "organify.last-opened-version" ? "0.24.0" : null,
    });
    vi.stubGlobal("fetch", fetcher);
    vi.spyOn(languageStore, "selected").mockResolvedValue(saved);
    vi.spyOn(languageStore, "activate").mockResolvedValue(undefined);
    vi.spyOn(languageStore.files, "get").mockResolvedValue({
      ...info,
      contents,
    });
    await initializeLanguage();
    expect(locale).toBe(expected);
    expect(document.documentElement.lang).toBe(expected);
    expect(fetcher).toHaveBeenCalledTimes(requests);
    if (requests) {
      const base = existing
        ? "https://example.test/organify/catalog/v1/"
        : "https://packages.example.test/languages/v1/";
      expect(fetcher.mock.calls.map(([url]) => url.href)).toEqual([
        base + "index.json",
        base + "es.json",
      ]);
    }
  },
);

it.each([true, false])(
  "keeps Spanish while upgrading the original package (migration available: %s)",
  async (available) => {
    const old = JSON.stringify({ Language: "Idioma" });
    vi.stubGlobal("document", {
      documentElement: {},
      baseURI: "https://example.test/organify/",
    });
    vi.stubGlobal("window", {});
    vi.spyOn(languageStore, "selected").mockResolvedValue("es");
    vi.spyOn(languageStore.files, "get").mockResolvedValue({
      ...info,
      revision: 1,
      contents: old,
      bytes: Buffer.byteLength(old),
      sha256: createHash("sha256").update(old).digest("hex"),
    });
    const activate = vi
      .spyOn(languageStore, "activate")
      .mockResolvedValue(undefined);
    vi.stubGlobal("fetch", async (url: URL) => {
      if (!available) throw new Error("offline");
      return new Response(
        url.pathname.endsWith("/es.json") ? contents : JSON.stringify(catalog),
      );
    });
    await initializeLanguage();
    expect(locale).toBe("es");
    expect(msg("Language")).toBe("Idioma");
    if (available) {
      expect(activate).toHaveBeenCalledWith("es", { ...info, contents });
      expect(msg("Open Settings from the header.")).toBe(
        "Accede a la sección de ajustes desde la cabecera.",
      );
    } else expect(activate).not.toHaveBeenCalled();
  },
);
