import { msg } from "./i18n";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { MoveRequest } from "@organify/storage";
import type { WorkspaceSession } from "./workspace-connection";
import { commitMove, moveError, type MoveSpace } from "./task-move";

interface QueueProps {
  session: WorkspaceSession;
  source: MoveSpace;
  spaces: MoveSpace[];
  completed: (source: MoveSpace, task: string, destination: string) => void;
}

export function TaskMoveQueue(props: QueueProps) {
  const [pending, setPending] = useState<MoveRequest[]>([]);
  const [failed, setFailed] = useState(false);
  const store = props.source.repositories.transfer;
  useEffect(
    () => store.pendingMoves(setPending, () => setFailed(true)),
    [store],
  );
  if (failed)
    return (
      <p role="alert">
        {msg("Could not read pending moves from")} {props.source.name}.
      </p>
    );
  return pending.map((request) => (
    <PendingMove key={request.id} {...props} request={request} />
  ));
}

function PendingMove({
  source,
  spaces,
  session,
  request,
  completed,
}: QueueProps & { request: MoveRequest }) {
  const target = spaces.find(
    (space) =>
      space.id === request.destination &&
      space.membershipId === request.membership,
  );
  const [error, setError] = useState("");
  const [attempt, retry] = useState(0);
  const complete = useRef(completed);
  useLayoutEffect(() => {
    complete.current = completed;
  }, [completed]);
  // The intent is immutable. New liveQuery results for another move must
  // not restart a request that has already been sent.
  const [intent] = useState(request);
  useEffect(() => {
    let active = true;
    const run = async () => {
      if (!target) {
        setError(
          msg("Could not open the destination with the original access."),
        );
        return;
      }
      setError("");
      try {
        await commitMove(session, source, target, intent, () => active);
        if (active) complete.current(source, intent.task, target.name);
      } catch (cause) {
        if (active) setError(moveError(cause));
      }
    };
    const timer = window.setTimeout(() => void run(), 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [source, target, session, attempt, intent]);
  useEffect(() => {
    if (!error) return;
    const online = () => retry((n) => n + 1);
    window.addEventListener("online", online);
    return () => window.removeEventListener("online", online);
  }, [error]);
  return (
    <div
      className="mb-3 rounded-lg border border-line p-3 text-sm"
      role={error ? "alert" : "status"}
    >
      <strong>{request.title}</strong> · {source.name} →{" "}
      {target?.name ?? msg("Destination unavailable")}
      {error ? (
        <>
          <p className="mt-1 text-danger">
            {msg("Move pending.")} {error}
          </p>
          <div className="flex flex-wrap gap-2">
            {target && (
              <button className="nav-link" onClick={() => retry((n) => n + 1)}>
                {msg("Retry")}
              </button>
            )}
            <button
              className="nav-link"
              onClick={() =>
                void source.repositories.transfer
                  .forgetMove(request)
                  .catch((cause) => setError(moveError(cause)))
              }
            >
              {msg("Stop retrying")}
            </button>
          </div>
        </>
      ) : (
        msg(" · Syncing move…")
      )}
    </div>
  );
}
