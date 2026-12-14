import { Injectable } from '@angular/core';
import { techStore } from '../../../data/tech/idb-kv';

/** a value the phone read once, with when it read it ("last updated" on the screens) */
export interface Stamped<T> { at: string; value: T }

/**
 * The read cache of the technician app (IndexedDB store `cache`): `me`, `agenda`, `job:<id>`, `visit:<id>`, `files:<owner>:<id>`, `surveys`, `survey:<id>`, `survey-client:<clientId>` (the server id a survey made
 * offline got), `products`. Values are stamped with the time they were stored.
 */
@Injectable({ providedIn: 'root' })
export class TechCache {
  private readonly kv = techStore('cache');

  async read<T>(key: string): Promise<Stamped<T> | undefined> {
    try { return await this.kv.get<Stamped<T>>(key); } catch { return undefined; }
  }
  async write<T>(key: string, value: T, at = new Date().toISOString()): Promise<void> {
    try { await this.kv.set<Stamped<T>>(key, { at, value }); } catch { /* storage full or blocked: the screen still has the value */ }
  }
  async update<T>(key: string, change: (v: T) => T): Promise<void> {
    const cur = await this.read<T>(key);
    if (cur) await this.write(key, change(cur.value), cur.at);
  }
  async remove(key: string): Promise<void> { try { await this.kv.delete(key); } catch { /* nothing to remove */ } }
  async clear(): Promise<void> { try { await this.kv.clear(); } catch { /* nothing to clear */ } }
}
