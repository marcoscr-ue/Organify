import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  automaticNotesEnabled,
  claimUpdateNotes,
  hadInstallation,
  releaseForVersion,
  setAutomaticNotes,
  subscribeToAutomaticNotes,
} from "./startup-notes";

beforeEach(() => {
  vi.stubGlobal("window", new EventTarget());
  const saved = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => saved.set(key, value),
  });
});

afterEach(() => vi.unstubAllGlobals());

it("distingue la primera instalación de la actualización desde una versión sin marcador", async () => {
  vi.stubGlobal("indexedDB", { databases: async () => [{ name: "organify" }] });
  expect(await hadInstallation("otra")).toBe(false);
  const existing = await hadInstallation("organify");
  expect(existing).toBe(true);
  expect(claimUpdateNotes("0.23.2", existing)?.version).toBe("0.23.2");
  expect(claimUpdateNotes("0.23.2", existing)).toBeUndefined();
});

it("omite la instalación inicial y solo anuncia una vez la versión nueva, incluso con pestañas antiguas", () => {
  expect(claimUpdateNotes("0.9.0", false)).toBeUndefined();
  expect(claimUpdateNotes("0.10.0", true)?.version).toBe("0.10.0");
  expect(claimUpdateNotes("0.9.0", true)).toBeUndefined();
  expect(claimUpdateNotes("0.10.0", true)).toBeUndefined();
  expect(claimUpdateNotes("0.23.2", true)?.version).toBe("0.23.2");
});

it("reactiva las notas en la siguiente actualización sin repetir las ocultas", () => {
  expect(automaticNotesEnabled()).toBe(true);
  localStorage.setItem("organify.hide-automatic-release-notes", "true");
  expect(automaticNotesEnabled()).toBe(false);
  expect(claimUpdateNotes("0.23.1", true)).toBeUndefined();
  setAutomaticNotes(true);
  expect(automaticNotesEnabled()).toBe(true);
  expect(claimUpdateNotes("0.23.1", true)).toBeUndefined();
  expect(claimUpdateNotes("0.23.2", true)?.version).toBe("0.23.2");
  expect(claimUpdateNotes("0.23.2", true)).toBeUndefined();
});

it("actualiza Ajustes al ocultar las notas desde el aviso o cambiar otra pestaña", () => {
  const notify = vi.fn();
  const unsubscribe = subscribeToAutomaticNotes(notify);
  setAutomaticNotes(false);
  expect(automaticNotesEnabled()).toBe(false);
  expect(notify).toHaveBeenCalledTimes(1);
  window.dispatchEvent(new Event("storage"));
  unsubscribe();
  setAutomaticNotes(true);
  expect(notify).toHaveBeenCalledTimes(2);
});

it("omite versiones de Windows en web y Android y usa las notas base en versiones preliminares", () => {
  expect(claimUpdateNotes("0.7.1", true)).toBeUndefined();
  expect(releaseForVersion("0.7.1")?.windowsOnly).toBe(true);
  expect(releaseForVersion("0.23.2-beta.1")?.version).toBe("0.23.2");
  expect(claimUpdateNotes("99.0.0", true)).toBeUndefined();
});

it("welcomes a new profile with the featured banner exactly once", () => {
  expect(claimUpdateNotes("0.25.0", false)?.banner?.artwork).toBe("world");
  expect(claimUpdateNotes("0.25.0", true)).toBeUndefined();
});

it("respects hidden announcements even for featured releases", () => {
  setAutomaticNotes(false);
  expect(claimUpdateNotes("0.25.0", false)).toBeUndefined();
  setAutomaticNotes(true);
  expect(claimUpdateNotes("0.25.0", true)).toBeUndefined();
});
