import { touchesRetired, type Op } from "@organify/core";

export function quotaError(error: unknown) {
  if (
    !error ||
    typeof error !== "object" ||
    !("code" in error) ||
    error.code !== "PT413" ||
    !("message" in error)
  )
    return;
  switch (error.message) {
    case "organify_quota_space":
      return "spaceQuota";
    case "organify_quota_account":
      return "accountQuota";
    case "organify_quota_project":
      return "projectQuota";
  }
}

export interface Change {
  opId: string;
  deviceId: string;
  ciphertext: string;
}
export interface Entry extends Change {
  cursor: string;
}
export interface Checkpoint {
  device: string;
  generation: number;
  cursor: string;
  clean: boolean;
  retired: string[];
}
export interface DeviceReply {
  generation: number;
  revoked: boolean;
  receipts?: Change[];
}
export interface SyncAdapter {
  push(changes: Change[], checkpoint?: Checkpoint): Promise<void>;
  register?(
    checkpoint: Checkpoint,
    relink?: boolean,
    downloaded?: string[],
  ): Promise<DeviceReply | undefined>;
  pull(cursor: string, limit: number): Promise<Entry[]>;
  subscribe(wake: () => void): () => void;
}
export interface SyncStore {
  pending(limit: number): Promise<Op[]>;
  acknowledge(ids: string[]): Promise<void>;
  cursor(): Promise<string>;
  apply(ops: Op[], cursor: string, generation?: number): Promise<void>;
  checkpoint?(): Promise<Checkpoint>;
  rebuild?(
    ops: Op[],
    cursor: string,
    previous: number,
    generation: number,
    retired: string[],
    reviewed?: string[],
  ): Promise<void>;
}
export interface OpCodec {
  seal(op: Op): Promise<string>;
  open(change: Change): Promise<Op>;
}

export class SyncEngine {
  private running?: Promise<void>;
  private lastSuccess?: number;
  private lastCheck = 0;
  private confirmed?: string;
  private blocked = false;
  get needsReview() {
    return this.blocked;
  }
  async recover(reviewed: string[]) {
    await this.running?.catch(() => {});
    if (!this.blocked)
      throw new Error("Vuelve a consultar el estado del dispositivo.");
    this.running = this.run(reviewed).finally(() => {
      this.running = undefined;
    });
    return this.running;
  }

  get lastSyncedAt() {
    return this.lastSuccess;
  }
  constructor(
    private readonly store: SyncStore,
    private readonly adapter: SyncAdapter,
    private readonly codec: OpCodec,
  ) {}

  // An in-flight poll may predate a transaction just committed via another RPC.
  async syncFresh(): Promise<void> {
    if (this.running) await this.running;
    return this.sync();
  }

  sync(): Promise<void> {
    this.running ??= this.run().finally(() => {
      this.running = undefined;
    });
    return this.running;
  }

  start(
    reportError: (error: unknown) => void,
    reportSuccess?: () => void,
  ): () => void {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    let delay = 1000;
    let active = false;
    const wake = async () => {
      if (stopped || active) return;
      clearTimeout(timer);
      active = true;
      try {
        await this.sync();
        delay = 1000;
        if (!stopped) {
          this.lastSuccess = Date.now();
          reportSuccess?.();
        }
      } catch (error) {
        delay = Math.min(delay * 2, 60_000);
        if (!stopped) reportError(error);
      } finally {
        active = false;
        if (!stopped) timer = setTimeout(wake, delay);
      }
    };
    const unsubscribe = this.adapter.subscribe(() => {
      void wake();
    });
    void wake();
    return () => {
      if (stopped) return;
      stopped = true;
      clearTimeout(timer);
      unsubscribe();
    };
  }

  private async prepare(reviewed?: string[]) {
    if (!this.store.checkpoint || !this.adapter.register) return;
    let point = await this.store.checkpoint();
    if (
      !reviewed &&
      !this.blocked &&
      point.clean &&
      this.confirmed === point.cursor &&
      Date.now() - this.lastCheck < 30000
    )
      return point;
    const state = await this.adapter.register(point);
    if (!state) {
      this.lastCheck = Date.now();
      this.confirmed = point.cursor;
      return;
    }
    const retired = new Set(point.retired);
    if (state.generation > point.generation) {
      if (state.receipts?.length !== state.generation - point.generation)
        throw new Error("Faltan comprobantes de purga.");
      for (const [index, receipt] of state.receipts.entries()) {
        const op = await this.codec.open(receipt);
        if (
          op.kind !== "set" ||
          op.field !== "purge:" + (point.generation + index + 1) ||
          !Array.isArray(op.value) ||
          !op.value.length
        )
          throw new Error("Comprobante de purga inválido.");
        for (const key of op.value) {
          if (typeof key !== "string" || !/^(item|project):.+/.test(key))
            throw new Error("Identificador de purga inválido.");
          retired.add(key);
        }
      }
    }
    const pending = point.clean ? [] : await this.store.pending(0xffffffff);
    const conflict = pending.some((op) => touchesRetired(op, retired));
    if (
      (state.revoked || conflict) &&
      (!reviewed || pending.some((op) => !reviewed.includes(op.id)))
    ) {
      this.blocked = true;
      throw new Error("Revisa este dispositivo en Nube y sincronización.");
    }
    if (state.revoked || state.generation !== point.generation || conflict) {
      if (!this.store.rebuild) throw new Error("Actualiza Organify.");
      // Reconstruct in memory first. Never clear a local replica on a partial download.
      const ops: Op[] = [];
      const downloaded: string[] = [];
      let cursor = "0";
      for (;;) {
        const entries = await this.adapter.pull(cursor, 100);
        if (!entries.length) break;
        for (const entry of entries) {
          if (BigInt(entry.cursor) <= BigInt(cursor))
            throw new Error("Cursor inválido");
          ops.push(await this.codec.open(entry));
          downloaded.push(entry.cursor);
          cursor = entry.cursor;
        }
      }
      const verified = await this.adapter.register(point, false, downloaded);
      if (
        verified?.generation !== state.generation ||
        verified.revoked !== state.revoked
      )
        throw new Error("El historial ha cambiado.");
      await this.store.rebuild(
        ops,
        cursor,
        point.generation,
        state.generation,
        [...retired],
        reviewed,
      );
      point = await this.store.checkpoint();
      const current = await this.adapter.register(point, state.revoked);
      if (
        !current ||
        current.revoked ||
        current.generation !== point.generation
      )
        throw new Error("Vuelve a sincronizar.");
    }
    this.blocked = false;
    this.lastCheck = Date.now();
    this.confirmed = point.clean ? point.cursor : undefined;
    return point;
  }

  private async run(reviewed?: string[]): Promise<void> {
    const point = await this.prepare(reviewed);
    const retired = new Set(point?.retired);
    const limit = 100;
    let blocked: unknown;
    for (;;) {
      const ops = await this.store.pending(limit);
      if (!ops.length) break;
      if (ops.some((op) => touchesRetired(op, retired))) {
        this.blocked = true;
        throw new Error("Revisa los cambios pendientes.");
      }
      const changes = await Promise.all(
        ops.map(async (op) => ({
          opId: op.id,
          deviceId: op.deviceId,
          ciphertext: await this.codec.seal(op),
        })),
      );
      try {
        await this.adapter.push(changes, point);
        this.confirmed = undefined;
      } catch (error) {
        if (!quotaError(error)) throw error;
        // Keep this batch queued. Pull remote changes before reporting the quota.
        blocked = error;
        break;
      }
      await this.store.acknowledge(ops.map((op) => op.id));
    }

    let cursor = await this.store.cursor();
    for (;;) {
      const entries = await this.adapter.pull(cursor, limit);
      if (!entries.length) break;
      const operations = await Promise.all(
        entries.map((entry) => this.codec.open(entry)),
      );
      cursor = entries[entries.length - 1].cursor;
      await this.store.apply(operations, cursor, point?.generation);
      if (entries.length < limit) break;
    }
    if (blocked) throw blocked;
  }
}

export class MemoryAdapter implements SyncAdapter {
  private readonly entries = new Map<string, Entry>();
  private readonly listeners = new Set<() => void>();
  online = true;

  async push(changes: Change[]): Promise<void> {
    if (!this.online) throw new Error("Sin conexión");
    for (const change of changes) {
      if (!this.entries.has(change.opId)) {
        this.entries.set(change.opId, {
          ...change,
          cursor: String(this.entries.size + 1),
        });
      }
    }
    for (const wake of this.listeners) wake();
  }

  async pull(cursor: string, limit: number): Promise<Entry[]> {
    if (!this.online) throw new Error("Sin conexión");
    return Array.from(this.entries.values()).slice(
      Number(cursor),
      Number(cursor) + limit,
    );
  }

  subscribe(wake: () => void): () => void {
    this.listeners.add(wake);
    return () => this.listeners.delete(wake);
  }
}
