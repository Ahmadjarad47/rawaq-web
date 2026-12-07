import { WritableSignal, signal } from '@angular/core';

export interface Paged<T> { items: T[]; total: number }

/**
 * Server-side paging state for one list screen: the API's `total` drives the paginator, every query/page change refetches exactly one page,
 * a stale response (older request) never overwrites a newer one. Plain class (no injection): the owning facade/page creates it.
 *
 * `fetch(query, page, size)` is 1-based like the API; mock mode passes a function that slices in memory.
 */
export class ServerPager<T, Q extends object> {
  readonly rows = signal<T[]>([]);
  readonly total = signal(0);
  readonly loading = signal(false);
  readonly loadedOnce = signal(false);
  readonly failed = signal(false);
  /** 0-based (mat-paginator) */
  readonly pageIndex = signal(0);
  readonly pageSize: WritableSignal<number>;
  readonly query: WritableSignal<Q>;
  private seq = 0;

  constructor(
    private readonly fetch: (q: Q, page: number, size: number) => Promise<Paged<T>>,
    initial: Q,
    private readonly o: { pageSize?: number; onRows?: (rows: T[]) => void } = {},
  ) {
    this.query = signal(initial);
    this.pageSize = signal(o.pageSize ?? 25);
  }

  /** merges the patch into the query, goes back to page 1 and refetches (no request when nothing changed) */
  setQuery(patch: Partial<Q>): Promise<void> {
    const cur = this.query();
    const changed = (Object.keys(patch) as (keyof Q)[]).some((k) => cur[k] !== patch[k]);
    if (!changed) return Promise.resolve();
    this.query.set({ ...cur, ...patch });
    this.pageIndex.set(0);
    return this.reload();
  }
  setPage(index: number, size: number = this.pageSize()): Promise<void> {
    if (size !== this.pageSize()) this.pageSize.set(size);
    this.pageIndex.set(index);
    return this.reload();
  }

  /** refetches the CURRENT page (live events, after a write). A page that no longer exists (rows deleted) falls back to the last one. */
  async reload(): Promise<void> {
    const n = ++this.seq;
    this.loading.set(true);
    try {
      const r = await this.fetch(this.query(), this.pageIndex() + 1, this.pageSize());
      if (n !== this.seq) return; // a newer request owns the screen
      if (!r.items.length && r.total > 0 && this.pageIndex() > 0) {
        this.pageIndex.set(Math.max(0, Math.ceil(r.total / this.pageSize()) - 1));
        return this.reload();
      }
      this.rows.set(r.items); this.total.set(r.total);
      this.failed.set(false); this.loadedOnce.set(true);
      this.o.onRows?.(r.items);
    } catch {
      if (n === this.seq) { this.failed.set(true); this.loadedOnce.set(true); }
    } finally {
      if (n === this.seq) this.loading.set(false);
    }
  }
}

/** trailing debounce (search boxes: ~300ms) with `cancel()` for ngOnDestroy / DestroyRef */
export function debounced<A extends unknown[]>(fn: (...a: A) => void, ms = 300): ((...a: A) => void) & { cancel(): void } {
  let t: ReturnType<typeof setTimeout> | undefined;
  const f = (...a: A): void => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
  f.cancel = (): void => clearTimeout(t);
  return f;
}
