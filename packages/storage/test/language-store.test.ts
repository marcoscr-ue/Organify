import "fake-indexeddb/auto";
import { expect, it } from "vitest";
import { languageStore } from "../src/language-store";

it("keeps English available and commits language selection with installation or removal", async () => {
  const file = {
    code: "es",
    name: "Español",
    revision: 1,
    contents: "{}",
    bytes: 2,
    sha256: "test",
  };
  expect(await languageStore.selected()).toBeUndefined();
  await languageStore.activate("es", file);
  expect(await languageStore.selected()).toBe("es");
  await expect(languageStore.activate("fr")).rejects.toThrow();
  expect(await languageStore.selected()).toBe("es");
  await languageStore.activate("en");
  expect(await languageStore.files.get("es")).toEqual(file);
  expect(await languageStore.remove("es")).toBe(false);
  await languageStore.activate("es", file);
  expect(await languageStore.remove("es")).toBe(true);
  expect(await languageStore.selected()).toBe("en");
  expect(await languageStore.files.get("es")).toBeUndefined();
  await expect(languageStore.remove("en")).rejects.toThrow();
});
