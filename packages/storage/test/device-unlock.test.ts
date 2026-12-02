import "fake-indexeddb/auto";
import Dexie from "dexie";
import { expect, it } from "vitest";
import { createDeviceUnlockStore, type SavedDeviceUnlock } from "../src/index";

async function savedUnlock(projectUrl: string, userId: string) {
  const result: SavedDeviceUnlock = {
    projectUrl,
    userId,
    envelopeId: "envelope",
    v: 1,
    deviceKey: await crypto.subtle.generateKey(
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"],
    ),
    iv: new Uint8Array(12),
    ciphertext: new ArrayBuffer(48),
  };
  return result;
}

it("recupera y olvida el desbloqueo por cuenta y proyecto", async () => {
  const store = createDeviceUnlockStore();
  const project = "https://accounts.example.test";
  const otherProject = "https://other.example.test";
  await store.save(await savedUnlock(project, "A"));
  await store.save(await savedUnlock(project, "B"));
  await store.save(await savedUnlock(otherProject, "A"));

  const savedA = await store.read(project, "A");
  expect(savedA?.userId).toBe("A");
  expect(savedA?.deviceKey.extractable).toBe(false);
  expect((await store.read(project, "B"))?.userId).toBe("B");
  await store.forget(project, "A");
  expect(await store.read(project, "A")).toBeUndefined();
  expect((await store.read(project, "B"))?.userId).toBe("B");
  expect((await store.read(otherProject, "A"))?.userId).toBe("A");
});

it("conserva el desbloqueo antiguo para su titular al guardar o borrar otras cuentas", async () => {
  const legacyDb = new Dexie("organify-device-unlock");
  legacyDb.version(1).stores({ keys: "projectUrl" });
  const legacyKeys = legacyDb.table<SavedDeviceUnlock, string>("keys");
  const project = "https://legacy.example.test";
  try {
    await legacyKeys.put(await savedUnlock(project, "A"));
    const store = createDeviceUnlockStore();
    expect(await store.read(project, "B")).toBeUndefined();
    await store.save(await savedUnlock(project, "B"));
    expect((await store.read(project, "A"))?.userId).toBe("A");
    await store.forget(project, "B");
    expect((await legacyKeys.get(project))?.userId).toBe("A");

    await store.save(await savedUnlock(project, "A"));
    expect(await legacyKeys.get(project)).toBeUndefined();
    expect((await store.read(project, "A"))?.userId).toBe("A");
    await store.forget(project, "A");
    expect(await store.read(project, "A")).toBeUndefined();

    await legacyKeys.put(await savedUnlock(project, "A"));
    await store.forget(project, "A");
    expect(await legacyKeys.get(project)).toBeUndefined();
  } finally {
    legacyDb.close();
  }
});
