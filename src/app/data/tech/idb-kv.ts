import { KvStore, MemoryKv } from '../../domain/tech/outbox';

/** the technician app's database: `cache` (agenda, jobs, visits, surveys, catalogue, me) and `outbox` (the write queue) */
export const TECH_DB = 'rawaq-tech';
export const TECH_STORES = ['cache', 'outbox'] as const;
export type TechStoreName = (typeof TECH_STORES)[number];

let opening: Promise<IDBDatabase> | null = null;

const done = <T>(r: IDBRequest<T>): Promise<T> => new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });

function open(): Promise<IDBDatabase> {
  return (opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const r = indexedDB.open(TECH_DB, 1);
    r.onupgradeneeded = () => { for (const s of TECH_STORES) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s); };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => { opening = null; reject(r.error); };
    r.onblocked = () => { opening = null; reject(new Error('IndexedDB blocked')); };
  }));
}

/** a tiny promise wrapper over one IndexedDB object store (out-of-line keys); values are structured clones, so a photo Blob is stored as it is */
export class IdbKv implements KvStore {
  constructor(private readonly store: TechStoreName) {}

  private async tx<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    const db = await open();
    return done(work(db.transaction(this.store, mode).objectStore(this.store)));
  }
  async get<T>(key: string): Promise<T | undefined> { return (await this.tx('readonly', (s) => s.get(key))) as T | undefined; }
  async set<T>(key: string, value: T): Promise<void> { await this.tx('readwrite', (s) => s.put(value, key)); }
  async delete(key: string): Promise<void> { await this.tx('readwrite', (s) => s.delete(key)); }
  async values<T>(): Promise<T[]> { return (await this.tx('readonly', (s) => s.getAll())) as T[]; }
  async clear(): Promise<void> { await this.tx('readwrite', (s) => s.clear()); }
}

/** IndexedDB in a browser that has it; a Map otherwise (server render, tests, private modes without it) */
export const techStore = (name: TechStoreName): KvStore =>
  typeof indexedDB !== 'undefined' && typeof window !== 'undefined' ? new IdbKv(name) : new MemoryKv();

/** sign-out: the phone forgets the technician cache and write queue of whoever was signed in (no-op where there is no IndexedDB) */
export async function clearTechDb(): Promise<void> {
  for (const s of TECH_STORES) { try { await techStore(s).clear(); } catch { /* storage blocked: nothing to clear */ } }
}
