import "fake-indexeddb/auto";
import {
  createTaskRepositories,
  type TaskRepositories,
  type TaskSnapshot,
} from "../src/index";

export const testRepo = (
  workspace?: string,
  database = "test-" + crypto.randomUUID(),
) => createTaskRepositories(database, workspace);

export function snapshot(store: TaskRepositories): Promise<TaskSnapshot> {
  return new Promise((resolve, reject) => {
    const stop = store.subscribe((value) => {
      stop();
      resolve(value);
    }, reject);
  });
}
