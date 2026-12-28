import type {
  Appearance,
  Id,
  Item,
  BoardData,
  BoardColumn,
  TaskTag,
  ItemChanges,
  NewItem,
  Inbox,
  Project,
  ProjectChanges,
  Status,
  Op,
  Routine,
  RoutineChanges,
  RoutineInput,
  CalendarEvent,
  EventInput,
  EventChanges,
  EventRecurrence,
} from "@organify/core";
import type { MoveBatch, MoveData, MoveRequest } from "./task-move";
export { moveRevision, type MoveBatch, type MoveRequest } from "./task-move";
import type { ExportSelection, OrganifyTransfer } from "./transfer-format";

export type EventFutureChanges = EventChanges & {
  recurrence?: EventRecurrence | null;
};

export type EventSeriesChanges = Omit<EventChanges, "timing"> & {
  projectId?: Id | null;
  timing?: {
    dayShift: number;
    allDay?: boolean;
    startTime?: string;
    duration?: { allDay: boolean; milliseconds: number };
    timeZone?: string;
  };
  recurrence?: Partial<EventRecurrence>;
};

export interface EventFutureImpact {
  replacesSchedule: boolean;
  segments: { title: string; from: string }[];
  exceptions: number;
  revision: string;
}

export interface TaskSnapshot extends BoardData {
  moveConflicts?: Item[];
  items: Item[];
  projects: Project[];
  routines: Routine[];
  events: CalendarEvent[];
}

export interface SavedView {
  id: Id;
  name: string;
  search: string;
  inbox: Inbox;
  projectId?: Id;
  status?: Status;
  layout: "list" | "board" | "calendar";
}

export interface TaskRepositories {
  board: {
    saveTag(tag: Omit<TaskTag, "id"> & { id?: Id }): Promise<Id>;
    removeTag(id: Id): Promise<void>;
    saveColumn(
      projectId: Id | undefined,
      column: Omit<BoardColumn, "id" | "order"> & { id?: Id },
      position: number,
    ): Promise<Id>;
    removeColumn(
      projectId: Id | undefined,
      id: Id,
      destination?: Id,
    ): Promise<void>;
    place(
      id: Id,
      projectId: Id | undefined,
      columnId: Id,
      relative?: { id: Id; after: boolean },
      tagIds?: Id[],
    ): Promise<void>;
  };
  transfer: {
    requestMove(
      task: Id,
      destination: string,
      membership?: string,
      projectId?: Id,
    ): Promise<MoveRequest>;
    pendingMoves(
      next: (requests: MoveRequest[]) => void,
      error: (error: unknown) => void,
    ): () => void;
    forgetMove(request: MoveRequest): Promise<void>;
    prepareMove(
      request: MoveRequest,
    ): Promise<{ batch: MoveBatch; data: MoveData } | undefined>;
    prepareIncoming(request: MoveRequest, data: MoveData): Promise<MoveBatch>;
    recoverMove(id: Id): Promise<void>;
    export(
      workspaceName: string,
      selection: ExportSelection,
    ): Promise<OrganifyTransfer>;
    import(file: OrganifyTransfer): Promise<void>;
  };
  workspace: {
    subscribe(
      next: (appearance: Appearance) => void,
      error: (error: unknown) => void,
    ): () => void;
    update(changes: Appearance): Promise<void>;
  };
  events: {
    create(input: EventInput): Promise<Id>;
    update(
      id: Id,
      changes: Partial<Omit<EventInput, "recurrence">>,
    ): Promise<void>;
    remove(id: Id): Promise<void>;
    updateOccurrence(
      id: Id,
      originalStart: string,
      changes: EventChanges,
    ): Promise<void>;
    cancelOccurrence(id: Id, originalStart: string): Promise<void>;
    previewFuture(
      id: Id,
      originalStart: string,
      changes: EventFutureChanges | null,
    ): Promise<EventFutureImpact>;
    changeFuture(
      id: Id,
      originalStart: string,
      changes: EventFutureChanges | null,
      revision: string,
    ): Promise<void>;
    previewSeries(
      id: Id,
      changes: EventSeriesChanges | null,
    ): Promise<EventFutureImpact>;
    changeSeries(
      id: Id,
      changes: EventSeriesChanges | null,
      revision: string,
    ): Promise<void>;
  };
  routines: {
    create(input: RoutineInput): Promise<Id>;
    update(id: Id, changes: RoutineChanges): Promise<void>;
    setPaused(id: Id, paused: boolean): Promise<void>;
    setStep(
      id: Id,
      cycle: string,
      step: string,
      checked: boolean,
    ): Promise<void>;
    remove(id: Id): Promise<void>;
  };
  documents: {
    subscribe(
      id: Id,
      next: (state: Uint8Array | undefined) => void,
      error: (error: unknown) => void,
    ): () => void;
    append(id: Id, update: Uint8Array): Promise<void>;
  };
  views: {
    subscribe(
      next: (views: SavedView[]) => void,
      error: (error: unknown) => void,
    ): () => void;
    save(view: Omit<SavedView, "id">): Promise<Id>;
    remove(id: Id): Promise<void>;
  };
  sync: {
    account(): Promise<{ userId: string; projectUrl?: string } | undefined>;
    tryBind(userId: string, projectUrl: string): Promise<boolean>;
    pendingCount(): Promise<number>;
    pending(limit: number): Promise<Op[]>;
    acknowledge(ids: string[]): Promise<void>;
    cursor(): Promise<string>;
    apply(ops: Op[], cursor: string, generation?: number): Promise<void>;
    checkpoint?(): Promise<{
      device: string;
      generation: number;
      cursor: string;
      clean: boolean;
      retired: string[];
    }>;
    rebuild?(
      ops: Op[],
      cursor: string,
      previous: number,
      generation: number,
      retired: string[],
      reviewed?: string[],
    ): Promise<void>;
    recovery?(): Promise<string[]>;
  };
  subscribe(
    next: (snapshot: TaskSnapshot) => void,
    error: (error: unknown) => void,
  ): () => void;
  items: {
    create(input: NewItem): Promise<Id>;
    duplicate(id: Id): Promise<Id>;
    update(
      id: Id,
      changes: ItemChanges,
      documentUpdate?: Uint8Array,
    ): Promise<void>;
    setProperty(
      id: Id,
      name: string,
      value: string | number | boolean | null,
    ): Promise<void>;
    move(id: Id, status: Status): Promise<void>;
    remove(id: Id): Promise<void>;
    removeMany(ids: readonly Id[], requiredStatus?: Status): Promise<Id[]>;
  };
  projects: {
    create(name: string, color?: string, appearance?: Appearance): Promise<Id>;
    update(id: Id, changes: ProjectChanges): Promise<void>;
    remove(id: Id): Promise<Id[]>;
  };
}

export { createTaskRepositories } from "./dexie-repositories";
export {
  decodeDocument,
  encodeDocument,
  parseOrganifyTransfer,
  type ExportSelection,
  type OrganifyTransfer,
} from "./transfer-format";
export {
  createDeviceUnlockStore,
  type SavedDeviceUnlock,
} from "./device-unlock";
export {
  languageStore,
  type LanguageInfo,
  type LanguageFile,
} from "./language-store";
