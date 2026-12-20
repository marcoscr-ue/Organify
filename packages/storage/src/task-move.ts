import * as Y from "yjs";
import {
  tickHlc,
  type Item,
  type Json,
  type Op,
  type Replica,
  type TaskTag,
} from "@organify/core";
import { v7 } from "uuid";
import { mapTags } from "./board-journal";
import { encodeDocument } from "./transfer-format";
import { documentPrefix, initialFields } from "./journal";

export interface MoveRequest {
  id: string;
  task: string;
  title: string;
  copy: string;
  destination: string;
  membership?: string;
  projectId?: string;
  revision: string;
  tags: string;
}
export interface MoveBatch {
  device: string;
  generation: number;
  cursor: string;
  ops: Op[];
}
export interface MoveData {
  item: Item;
  tags: TaskTag[];
  document?: string;
}

// Never transfer the update log. It can contain deleted text, attributes and
// entire deleted blocks. Rebuild only the live Tiptap tree (or legacy Y.Text).
export function visibleDocument(bytes: Uint8Array) {
  const source = new Y.Doc();
  const copy = new Y.Doc();
  try {
    Y.applyUpdate(source, bytes);
    if (source.store.pendingStructs || source.store.pendingDs)
      throw new Error(
        "Faltan cambios de la descripción. Sincroniza antes de continuar.",
      );
    if (source.share.has("default")) {
      const blocks = source.getXmlFragment("default").toArray();
      copy.getXmlFragment("default").insert(
        0,
        blocks.map((block) => {
          if (!(block instanceof Y.XmlElement || block instanceof Y.XmlText))
            throw new Error("Bloque de descripción desconocido.");
          return block.clone();
        }),
      );
    } else {
      for (const key of source.share.keys())
        copy.getText(key).applyDelta(source.getText(key).toDelta());
    }
    return encodeDocument(Y.encodeStateAsUpdate(copy));
  } finally {
    source.destroy();
    copy.destroy();
  }
}

// Compare winning field identities, not object key order. The snapshot includes
// both the state vector and deletions, and survives compaction of Yjs updates.
export function moveRevision(state: Replica, document?: Uint8Array) {
  const ids = Object.values(state.fields)
    .map((op) => op.id)
    .sort();
  if (!document) return JSON.stringify([ids]);
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, document);
    return JSON.stringify([
      ids,
      encodeDocument(Y.encodeSnapshot(Y.snapshot(doc))),
      Boolean(doc.store.pendingStructs || doc.store.pendingDs),
    ]);
  } finally {
    doc.destroy();
  }
}

export function incomingFields(
  request: MoveRequest,
  data: MoveData,
  existing: TaskTag[],
  workspaceId: string,
  order: string,
) {
  const { item, tags, document } = data;
  const mapping = mapTags(existing, tags);
  const props = { ...item.props };
  delete props.boardColumn;
  delete props.projectColumn;
  const copy: Item = {
    ...item,
    id: request.copy,
    workspaceId,
    order,
    projectId: request.projectId,
    props,
    tagIds: [
      ...new Set(item.tagIds.flatMap((id) => mapping.tags.get(id) ?? [])),
    ],
  };
  const fields: [string, string, Json][] = mapping.added.map(
    ({ id, name, color }) => ["board/tags", "b:" + id, { name, color }],
  );
  for (const [field, value] of initialFields("item", copy))
    fields.push([copy.id, field, value]);
  if (document) fields.push([copy.id, documentPrefix + v7(), document]);
  return fields;
}

export function moveOperations(
  deviceId: string,
  previous: string | undefined,
  request: MoveRequest,
  fields?: [string, string, Json][],
): Op[] {
  let clock = previous;
  const base = (entityId: string) => ({
    v: 1 as const,
    id: v7(),
    deviceId,
    entity: "item" as const,
    entityId,
    hlc: (clock = tickHlc(Date.now(), clock)),
  });
  return fields
    ? fields.map(([id, field, value]) => ({
        ...base(id),
        kind: "set",
        field,
        value,
      }))
    : [
        {
          ...base(request.task),
          id: request.id,
          kind: "delete",
          moveRevision: request.revision,
        },
      ];
}
