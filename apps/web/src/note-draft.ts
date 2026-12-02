import * as Y from "yjs";
import type { TaskRepositories } from "@organify/storage";

// Keep only local Yjs updates. Remote changes still merge into the editor,
// and saving never replaces another device's document with a stale snapshot.
export function createNoteDraft(documents: TaskRepositories["documents"]) {
  let pending: Uint8Array[] = [];
  return {
    documents: {
      subscribe: documents.subscribe,
      append: async (_id: string, update: Uint8Array) => {
        pending.push(update);
      },
    },
    update: () => (pending.length ? Y.mergeUpdates(pending) : undefined),
    reset: () => {
      pending = [];
    },
  };
}
