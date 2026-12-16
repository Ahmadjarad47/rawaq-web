/**
 * The technician app's write queue (docs/modules/17-technician-app.md section 6): every write the phone makes goes here first with an `Idempotency-Key` made once, and is replayed IN ORDER
 * when the network is back. Pure (no Angular, no IndexedDB): the storage is a small key-value port and the network call is a function, so the rules are tested with in-memory fakes.
 *
 * Replay rules:
 * - one entry at a time, oldest first (`seq`);
 * - success removes the entry; its answer may carry the new version of the target (later entries that were queued on top of it take that version), or the server id of a survey
 *   created offline (later entries that named the survey by its client id take the id);
 * - a network failure (status 0, 5xx, 408, 429, or 401 after the token refresh failed) STOPS the run: everything stays as it is for the next run;
 * - 412 marks the entry `conflict` (the office changed the record): the UI offers "refresh and retry" (new version) or "discard";
 * - any other 4xx marks it `rejected` with the server's message (discard only);
 * - once an entry of a target is in conflict or rejected, the later entries of that target wait (they were made on top of it); entries of other targets go on.
 */

export type OutboxKind = 'job-status' | 'job-note' | 'visit-done' | 'visit-note' | 'survey-create' | 'survey-update' | 'survey-submit' | 'photo' | 'signature';
export type OutboxState = 'pending' | 'conflict' | 'rejected';

export interface OutboxEntry<P = unknown> {
  /** the `Idempotency-Key` (uuid), made once when the user acted: a replay sends the same one */
  id: string;
  /** the order of the queue */
  seq: number;
  kind: OutboxKind;
  /** what the entry changes: `job:<id>`, `visit:<id>`, `survey:<id or client id>` */
  target: string;
  /** the version (ETag) the write expects, for the kinds that send `If-Match` */
  version?: string | null;
  payload: P;
  state: OutboxState;
  /** the server's message of a rejected entry (or of a conflict) */
  error?: string | null;
  /** the server error code (`Job.SignatureRequired`…) */
  code?: string | null;
  createdAt: string;
  /** tries so far (network failures included) */
  tries: number;
}

/** the minimal key-value port: IndexedDB in the browser, a Map in tests and on the server */
export interface KvStore {
  get<T>(key: string): Promise<T | undefined>;
  set<T>(key: string, value: T): Promise<void>;
  delete(key: string): Promise<void>;
  values<T>(): Promise<T[]>;
  clear(): Promise<void>;
}

/** what an executor answers on success: the target's new version, and for a survey created offline its server id */
export interface ReplayResult { version?: string | null; serverId?: string | null }

/** an executor failure: the HTTP status (0 = no network) and the server's code and message */
export interface ReplayError { status: number; code?: string; message?: string }

export type Executor = (entry: OutboxEntry) => Promise<ReplayResult | void>;

export interface ReplaySummary { sent: number; conflicts: number; rejected: number; stopped: boolean }

export const isReplayError = (e: unknown): e is ReplayError => typeof e === 'object' && e !== null && typeof (e as ReplayError).status === 'number';

/** no network, a server or gateway fault, a timeout or a rate limit: try again later, change nothing */
export const isTransient = (status: number): boolean => status === 0 || status === 401 || status === 408 || status === 429 || status >= 500;

/** the client id of a survey target, so its later entries can be re-pointed at the server id */
const surveyTarget = (id: string): string => 'survey:' + id;

/** the kinds that send `If-Match` and carry a version on to the next entry of the same target */
const VERSIONED: ReadonlySet<OutboxKind> = new Set(['job-status', 'visit-done', 'survey-update', 'survey-submit']);

export class Outbox {
  constructor(private readonly store: KvStore) {}

  async list(): Promise<OutboxEntry[]> {
    return (await this.store.values<OutboxEntry>()).sort((a, b) => a.seq - b.seq);
  }

  /**
   * queues a write. `version` is the version the screen holds; when an earlier pending entry of the same target exists, the entry waits for the version that one returns
   * (`chained`, filled in by the replay), so two moves made offline (on the way, then done) do not conflict with each other.
   */
  async add<P>(e: { id: string; kind: OutboxKind; target: string; version?: string | null; payload: P }, now = new Date().toISOString()): Promise<OutboxEntry<P>> {
    const all = await this.list();
    const entry: OutboxEntry<P> = {
      id: e.id, seq: (all.at(-1)?.seq ?? 0) + 1, kind: e.kind, target: e.target, version: e.version ?? null, payload: e.payload, state: 'pending', createdAt: now, tries: 0,
    };
    await this.store.set(entry.id, entry);
    return entry;
  }

  async get(id: string): Promise<OutboxEntry | undefined> { return this.store.get<OutboxEntry>(id); }
  async put(e: OutboxEntry): Promise<void> { await this.store.set(e.id, e); }
  async remove(id: string): Promise<void> { await this.store.delete(id); }

  /** the pending create of a survey made offline (its edits rewrite this body, section 6.4) */
  async pendingCreate(clientId: string): Promise<OutboxEntry | undefined> {
    return (await this.list()).find((e) => e.kind === 'survey-create' && e.target === surveyTarget(clientId));
  }

  /** a conflict the user chose to retry: the fresh version, back to pending */
  async retry(id: string, version?: string | null): Promise<void> {
    const e = await this.get(id);
    if (!e) return;
    await this.put({ ...e, state: 'pending', error: null, code: null, ...(version !== undefined ? { version } : {}) });
  }

  /** replays the queue in order (see the rules above) */
  async replay(execute: Executor): Promise<ReplaySummary> {
    const summary: ReplaySummary = { sent: 0, conflicts: 0, rejected: 0, stopped: false };
    const blocked = new Set<string>();
    for (const listed of await this.list()) {
      // re-read: an earlier success may have re-pointed or re-versioned this one
      const entry = await this.get(listed.id);
      if (!entry) continue;
      if (entry.state !== 'pending') { blocked.add(entry.target); continue; }
      if (blocked.has(entry.target)) continue;
      try {
        const result = (await execute(entry)) ?? {};
        await this.remove(entry.id);
        summary.sent++;
        await this.carryOn(entry, result);
      } catch (err) {
        const e: ReplayError = isReplayError(err) ? err : { status: 0, message: String(err) };
        // the entry was removed while it was in flight (sign-out cleared the queue, or the user discarded it): never write it back
        if (!(await this.get(entry.id))) continue;
        if (isTransient(e.status)) {
          await this.put({ ...entry, tries: entry.tries + 1 });
          summary.stopped = true;
          break;
        }
        const state: OutboxState = e.status === 412 ? 'conflict' : 'rejected';
        await this.put({ ...entry, state, error: e.message ?? null, code: e.code ?? null, tries: entry.tries + 1 });
        blocked.add(entry.target);
        if (state === 'conflict') summary.conflicts++;
        else summary.rejected++;
      }
    }
    return summary;
  }

  /** after a success: the later entries of the same target take its new version (and a survey made offline its server id) */
  private async carryOn(done: OutboxEntry, result: ReplayResult): Promise<void> {
    const newTarget = done.kind === 'survey-create' && result.serverId ? surveyTarget(result.serverId) : null;
    if (!result.version && !newTarget) return;
    for (const later of await this.list()) {
      if (later.seq <= done.seq || later.target !== done.target) continue;
      const next: OutboxEntry = { ...later };
      if (newTarget) {
        next.target = newTarget;
        next.payload = { ...(later.payload as object), surveyId: result.serverId };
      }
      if (result.version && VERSIONED.has(later.kind)) next.version = result.version;
      await this.put(next);
    }
  }
}

/** a Map-backed store (tests, the server render, a browser without IndexedDB) */
export class MemoryKv implements KvStore {
  private readonly map = new Map<string, unknown>();
  async get<T>(key: string): Promise<T | undefined> { return this.map.get(key) as T | undefined; }
  async set<T>(key: string, value: T): Promise<void> { this.map.set(key, structuredClone(value)); }
  async delete(key: string): Promise<void> { this.map.delete(key); }
  async values<T>(): Promise<T[]> { return [...this.map.values()].map((v) => structuredClone(v) as T); }
  async clear(): Promise<void> { this.map.clear(); }
}
