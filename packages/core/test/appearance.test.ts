import { describe, expect, it } from "vitest";
import {
  appearanceChanges,
  cleanAppearance,
  coverPresets,
  isCoverImage,
  isCoverFrame,
} from "../src";

describe("imágenes y descripciones", () => {
  it("valida y guarda únicamente números de encuadre, sin modificar imágenes", () => {
    const coverFrame = { fit: "contain", zoom: 1.5, x: 20, y: 80 } as const;
    expect(isCoverFrame(coverFrame)).toBe(true);
    expect(cleanAppearance({ coverFrame })).toEqual({ coverFrame });
    expect(cleanAppearance({ coverFrame: undefined })).toEqual({
      coverFrame: undefined,
    });
    for (const invalid of [
      null,
      {},
      { ...coverFrame, fit: "stretch" },
      { ...coverFrame, zoom: 0.9 },
      { ...coverFrame, zoom: 3.1 },
      { ...coverFrame, x: -1 },
      { ...coverFrame, y: 101 },
      { ...coverFrame, x: NaN },
      { ...coverFrame, zoom: Infinity },
    ]) {
      expect(isCoverFrame(invalid)).toBe(false);
    }
    expect(() =>
      cleanAppearance({ coverFrame: { ...coverFrame, x: -1 } }),
    ).toThrow("encuadre");
  });

  it("envía solo los campos editados y permite restablecer el encuadre", () => {
    const initial = {
      description: "Objetivos",
      coverImage: "preset:sea",
      coverFrame: { fit: "contain", zoom: 1, x: 50, y: 50 },
    } as const;
    expect(
      appearanceChanges(
        { ...initial, coverFrame: { ...initial.coverFrame } },
        initial,
      ),
    ).toEqual({});
    expect(
      appearanceChanges(
        { ...initial, description: "Nuevos objetivos" },
        initial,
      ),
    ).toEqual({ description: "Nuevos objetivos" });
    expect(
      appearanceChanges({ ...initial, coverFrame: undefined }, initial),
    ).toEqual({ coverFrame: undefined });
    expect(appearanceChanges({}, {})).toEqual({});
  });
  it("acepta las imágenes incluidas y URLs HTTP y HTTPS", () => {
    for (const preset of coverPresets)
      expect(isCoverImage(`preset:${preset}`)).toBe(true);
    expect(isCoverImage("https://example.com/image.jpg?size=400#cover")).toBe(
      true,
    );
    expect(isCoverImage("http://localhost:5173/image.png")).toBe(true);
  });

  it.each([
    undefined,
    null,
    2,
    "",
    "preset:unknown",
    "/image.png",
    "javascript:alert(1)",
    "data:image/svg+xml,test",
    "file:///image.png",
    "https://user:password@example.com/image.png",
    `https://example.com/${"x".repeat(2048)}`,
  ])("descarta una imagen inválida: %s", (value) => {
    expect(isCoverImage(value)).toBe(false);
  });

  it("permite vaciar y restablecer campos, conserva cambios parciales y limita la descripción", () => {
    expect(
      cleanAppearance({ description: "  Un proyecto\ncon objetivos  " }),
    ).toEqual({ description: "Un proyecto\ncon objetivos" });
    expect(cleanAppearance({ description: "" })).toEqual({ description: "" });
    expect(cleanAppearance({ coverImage: undefined })).toEqual({
      coverImage: undefined,
    });
    expect(cleanAppearance({})).toEqual({});
    expect(() => cleanAppearance({ description: "x".repeat(2001) })).toThrow(
      "2000",
    );
    expect(() =>
      cleanAppearance({ coverImage: "javascript:alert(1)" }),
    ).toThrow("URL");
  });
});
