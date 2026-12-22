import { afterEach, describe, expect, it, vi } from "vitest";
import { isDeleteSwipe } from "./task-swipe";
import { letterKey, readShortcuts, remapShortcut } from "./workspace-shortcuts";

vi.mock("./desktop-windows", () => ({ desktopWindow: undefined }));
afterEach(() => vi.unstubAllGlobals());

describe("atajos del espacio de trabajo", () => {
  const defaults = {
    save: "g",
    edit: "e",
    rename: "r",
    delete: "c",
    duplicate: "d",
    mark: "m",
    tag: "t",
    create: "n",
    sidebar: "s",
  };

  it("libera la asignación anterior cuando una letra cambia de acción", () => {
    expect(remapShortcut(defaults, "delete", "r")).toEqual({
      save: "g",
      edit: "e",
      rename: null,
      delete: "r",
      duplicate: "d",
      mark: "m",
      tag: "t",
      create: "n",
      sidebar: "s",
    });
  });

  it("desasigna una tecla sin cambiar las demás", () => {
    expect(remapShortcut(defaults, "create", null)).toEqual({
      ...defaults,
      create: null,
    });
  });

  it("reconoce letras del teclado español y descarta teclas de navegación", () => {
    expect(letterKey("Ñ")).toBe("ñ");
    expect(letterKey("ArrowRight")).toBeUndefined();
  });

  it("respeta G si ya se usa y permite cambiar o desactivar Guardar", () => {
    for (const [saved, expected] of [
      [{ edit: "g" }, null],
      [{ save: "h" }, "h"],
      [{ save: null }, null],
    ] as const) {
      vi.stubGlobal("localStorage", { getItem: () => JSON.stringify(saved) });
      expect(readShortcuts().save).toBe(expected);
    }
  });

  it("añade S al actualizar sin quitar una asignación personalizada anterior", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => JSON.stringify({ edit: "s" }),
    });
    try {
      expect(readShortcuts()).toMatchObject({ edit: "s", sidebar: null });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("añade T para etiquetar sin desplazar otra asignación y respeta su desactivación", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => JSON.stringify({ rename: "t" }),
    });
    expect(readShortcuts()).toMatchObject({ rename: "t", tag: null });
    expect(remapShortcut(defaults, "tag", "m")).toMatchObject({
      tag: "m",
      mark: null,
    });
    vi.stubGlobal("localStorage", {
      getItem: () => JSON.stringify({ tag: null }),
    });
    expect(readShortcuts().tag).toBeNull();
  });

  it("añade M para marcar respetando las asignaciones anteriores y permite reasignarla", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => JSON.stringify({ edit: "m" }),
    });
    expect(readShortcuts()).toMatchObject({ edit: "m", mark: null });
    expect(remapShortcut(defaults, "mark", "e")).toMatchObject({
      edit: null,
      mark: "e",
    });
  });

  it("asigna D a duplicar y C a borrar por defecto y al migrar la antigua D", () => {
    for (const saved of [
      null,
      {},
      { edit: "e", rename: "r", delete: "d", create: "n", sidebar: "s" },
    ]) {
      vi.stubGlobal("localStorage", { getItem: () => JSON.stringify(saved) });
      expect(readShortcuts()).toEqual(defaults);
    }
  });

  it("respeta teclas personalizadas y acciones desactivadas al añadir duplicación", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => JSON.stringify({ edit: "d", delete: "x", rename: null }),
    });
    expect(readShortcuts()).toMatchObject({
      edit: "d",
      delete: "x",
      rename: null,
      duplicate: null,
    });
    vi.stubGlobal("localStorage", {
      getItem: () => JSON.stringify({ create: "c", delete: "d" }),
    });
    expect(readShortcuts()).toMatchObject({
      create: "c",
      delete: null,
      duplicate: "d",
    });
    vi.stubGlobal("localStorage", {
      getItem: () => JSON.stringify({ duplicate: "x", delete: "d" }),
    });
    expect(readShortcuts()).toMatchObject({ duplicate: "x", delete: "d" });
  });

  it("reasigna duplicación liberando su tecla anterior y descarta preferencias malformadas", () => {
    expect(remapShortcut(defaults, "delete", "d")).toMatchObject({
      delete: "d",
      duplicate: null,
    });
    for (const saved of ["text", 42, true, []]) {
      vi.stubGlobal("localStorage", { getItem: () => JSON.stringify(saved) });
      expect(readShortcuts()).toEqual(defaults);
    }
  });
});

describe("gesto de borrado", () => {
  it("requiere un desplazamiento suficiente y predominantemente a la derecha", () => {
    expect(isDeleteSwipe(90, -30)).toBe(true);
    expect(isDeleteSwipe(30, 0)).toBe(false);
    expect(isDeleteSwipe(-90, 0)).toBe(false);
    expect(isDeleteSwipe(90, 80)).toBe(false);
  });
});
