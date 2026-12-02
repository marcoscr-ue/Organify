import { expect, it, vi } from "vitest";
import * as Y from "yjs";
import { createNoteDraft } from "./note-draft";

it("descarta solo los cambios locales al cancelar y conserva las ediciones remotas al guardar", async () => {
  const append = vi.fn();
  const draft = createNoteDraft({ subscribe: vi.fn(), append });
  const local = new Y.Doc();
  const remote = new Y.Doc();
  local.getText("text").insert(0, "Borrador");
  await draft.documents.append("task", Y.encodeStateAsUpdate(local));
  expect(append).not.toHaveBeenCalled();
  draft.reset();
  expect(draft.update()).toBeUndefined();

  const edited = new Y.Doc();
  edited.getText("text").insert(0, "Local");
  remote.getText("text").insert(0, "Remoto");
  await draft.documents.append("task", Y.encodeStateAsUpdate(edited));
  Y.applyUpdate(remote, draft.update()!);
  expect(remote.getText("text").toString()).toContain("Local");
  expect(remote.getText("text").toString()).toContain("Remoto");
  local.destroy();
  remote.destroy();
  edited.destroy();
});
