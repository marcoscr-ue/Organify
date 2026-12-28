import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { readFileSync, readdirSync } from "node:fs";
import { afterEach, expect, it, vi } from "vitest";
import { locale, msg, setLanguage } from "./i18n";
import { languageStore } from "@organify/storage";
import { initializeLanguage, parseCatalog, verify } from "./language-packages";
import { parseCapture } from "./quick-capture";
import { releases } from "./release-history";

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
const contents = readFileSync(new URL("es.json", dir), "utf8").replace(
  /\r\n/g,
  "\n",
);
afterEach(() => {
  setLanguage("en");
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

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
it("detects dates in the selected language", () => {
  const now = new Date(2026, 10, 15, 11);
  expect(parseCapture("Call tomorrow at 10:00", true, now, "en")).toEqual({
    ...parseCapture("Llamar mañana a las 10:00", true, now, "es"),
    title: "Call",
  });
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
