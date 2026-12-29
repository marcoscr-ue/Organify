import { expect, it } from "vitest";
import { version } from "../package.json";
import { releaseNotes, releases } from "./release-history";

it("incluye notas para la versión común de la PWA y Android", () => {
  expect(releases.find((entry) => !entry.windowsOnly)?.version).toBe(version);
  for (const platform of ["pwa", "android"])
    expect(releaseNotes(version, platform)).toContain("- ");
});

it("genera las notas con los textos del historial y sin las etiquetas de categoría", () => {
  const release = releases.find(({ version }) => version === "0.19.0")!;
  expect(releaseNotes(release.version)).toBe(
    release.changes.map(({ text }) => `- ${text}\n`).join(""),
  );
  expect(releaseNotes(release.version)).not.toMatch(
    /¡Nuevo!|Actualizado:|Mejorado:/,
  );
});

it("incluye los cambios exclusivos de Windows según la plataforma", () => {
  const release = releases.find(({ version }) => version === "0.14.0")!;
  const windowsChange = release.changes.find(({ windowsOnly }) => windowsOnly)!;
  for (const platform of ["all", "windows", "pwa-windows"])
    expect(releaseNotes(release.version, platform)).toContain(
      windowsChange.text,
    );
  for (const platform of ["android", "pwa"])
    expect(releaseNotes(release.version, platform)).not.toContain(
      windowsChange.text,
    );
  expect(releaseNotes("0.7.1", "windows")).toContain(
    "Window controls now work in the top bar on Windows.",
  );
});

it("usa la versión base para una prerelease sin entrada propia y requiere notas para versiones nuevas", () => {
  expect(releaseNotes("0.19.0-beta.1", "windows")).toBe(
    releaseNotes("0.19.0", "windows"),
  );
  expect(() => releaseNotes("99.0.0")).toThrow("Faltan las notas");
});
