import type { Op } from "./operations";

// New references to a removed project must also be reviewed on a stale replica.
export function touchesRetired(op: Op, retired: ReadonlySet<string>) {
  if (retired.has(op.entity + ":" + op.entityId)) return true;
  if (
    op.entity === "item" &&
    op.entityId.startsWith("board/") &&
    retired.has("project:" + op.entityId.slice(6))
  )
    return true;
  return (
    op.kind === "set" &&
    ["projectId", "routine:projectId", "event:projectId"].includes(op.field) &&
    typeof op.value === "string" &&
    retired.has("project:" + op.value)
  );
}
