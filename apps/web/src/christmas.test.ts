import { afterEach, expect, it, vi } from "vitest";
import { christmasSeason, rememberGreeting, shouldGreet } from "./christmas";

afterEach(() => vi.unstubAllGlobals());

it("muestra la decoración del 15 de diciembre al 13 de enero según la hora local cada año", () => {
  for (const year of [2026, 2027]) {
    expect(christmasSeason(new Date(year, 11, 14, 23, 59))).toBeUndefined();
    expect(christmasSeason(new Date(year, 11, 15))).toBe(year);
    expect(christmasSeason(new Date(year, 11, 31, 23, 59))).toBe(year);
    expect(christmasSeason(new Date(year + 1, 0, 1))).toBe(year);
    expect(christmasSeason(new Date(year + 1, 0, 13, 23, 59))).toBe(year);
    expect(christmasSeason(new Date(year + 1, 0, 14))).toBeUndefined();
  }
});

it("saluda una vez por temporada, aunque cambie el año", () => {
  const saved = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => saved.set(key, value),
  });
  expect(shouldGreet(undefined)).toBe(false);
  expect(shouldGreet(christmasSeason(new Date(2026, 11, 24)))).toBe(true);
  rememberGreeting(2026);
  expect(shouldGreet(2026, true)).toBe(true);
  expect(shouldGreet(undefined, true)).toBe(false);
  expect(shouldGreet(christmasSeason(new Date(2026, 11, 25)))).toBe(false);
  expect(shouldGreet(christmasSeason(new Date(2027, 0, 6)))).toBe(false);
  expect(shouldGreet(christmasSeason(new Date(2027, 11, 15)))).toBe(true);
});
