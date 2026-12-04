import { Repository } from '../ports/repository';

const PREFIX = 'rawaq:v1:';
/** localStorage-backed repository; seeds itself on first use. The seed may be lazy (a dynamic import) so seed data stays out of the initial bundle. */
export class LocalRepository<T extends { id: string }> implements Repository<T> {
  private cache: T[] | null = null;
  private pending: Promise<T[]> | null = null;
  constructor(readonly key: string, private readonly seed: () => T[] | Promise<T[]>) {}

  private read(): Promise<T[]> {
    if (this.cache) return Promise.resolve(this.cache);
    return (this.pending ??= this.load());
  }
  private async load(): Promise<T[]> {
    const browser = typeof window !== 'undefined';
    try {
      const raw = !browser ? null : localStorage.getItem(PREFIX + this.key);
      if (raw) return (this.cache = JSON.parse(raw) as T[]);
    } catch { /* corrupted → reseed */ }
    const seeded = await this.seed();
    // a write (replaceAll/remove) that landed while the seed was loading wins
    if (!this.cache) { this.cache = seeded; if (browser) this.write(); }
    return this.cache;
  }
  private write(): void {
    if (typeof window === 'undefined') return;
    try { localStorage.setItem(PREFIX + this.key, JSON.stringify(this.cache)); } catch { /* quota */ }
  }
  async list(): Promise<T[]> { return structuredClone(await this.read()); }
  async get(id: string): Promise<T | undefined> { return structuredClone((await this.read()).find((x) => x.id === id)); }
  async save(e: T): Promise<T> {
    const all = await this.read();
    const i = all.findIndex((x) => x.id === e.id);
    if (i >= 0) all[i] = structuredClone(e); else all.unshift(structuredClone(e));
    this.write();
    return e;
  }
  async remove(id: string): Promise<void> { this.cache = (await this.read()).filter((x) => x.id !== id); this.write(); }
  async replaceAll(items: T[]): Promise<void> { this.cache = structuredClone(items); this.pending = null; this.write(); }
}
export const resetMockData = (): void => {
  try { Object.keys(localStorage).filter((k) => k.startsWith(PREFIX)).forEach((k) => localStorage.removeItem(k)); } catch { /* storage blocked */ }
};
