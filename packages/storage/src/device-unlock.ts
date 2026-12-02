import Dexie from "dexie";

export interface SavedDeviceUnlock {
  projectUrl: string;
  userId: string;
  envelopeId: string;
  v: 1;
  deviceKey: CryptoKey;
  iv: Uint8Array<ArrayBuffer>;
  ciphertext: ArrayBuffer;
}

type UnlockRow =
  SavedDeviceUnlock | { projectUrl: string; unlock: SavedDeviceUnlock };

function accountKey(projectUrl: string, userId: string) {
  // The prefix cannot collide with the HTTP(S) URLs used as legacy keys.
  return `account:${JSON.stringify([projectUrl, userId])}`;
}

export function createDeviceUnlockStore() {
  // Keep the existing primary key so older clients can still open the store.
  // The authenticated context stays inside the record, separate from the lookup key.
  const db = new Dexie("organify-device-unlock");
  db.version(1).stores({ keys: "projectUrl" });
  const keys = db.table<UnlockRow, string>("keys");

  async function legacyUnlock(projectUrl: string, userId: string) {
    const saved = await keys.get(projectUrl);
    if (saved && !("unlock" in saved) && saved.userId === userId) return saved;
  }

  return {
    read(projectUrl: string, userId: string) {
      return db.transaction("r", keys, async () => {
        const row = await keys.get(accountKey(projectUrl, userId));
        if (row && "unlock" in row) {
          const { unlock } = row;
          if (unlock.projectUrl === projectUrl && unlock.userId === userId)
            return unlock;
        }
        return legacyUnlock(projectUrl, userId);
      });
    },
    async save(unlock: SavedDeviceUnlock) {
      const { projectUrl, userId } = unlock;
      await db.transaction("rw", keys, async () => {
        await keys.put({ projectUrl: accountKey(projectUrl, userId), unlock });
        if (await legacyUnlock(projectUrl, userId))
          await keys.delete(projectUrl);
      });
    },
    forget(projectUrl: string, userId: string) {
      return db.transaction("rw", keys, async () => {
        await keys.delete(accountKey(projectUrl, userId));
        if (await legacyUnlock(projectUrl, userId))
          await keys.delete(projectUrl);
      });
    },
  };
}
