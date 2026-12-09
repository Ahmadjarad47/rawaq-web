import { describe, expect, it, vi } from 'vitest';
import { Paged, ServerPager, debounced } from './server-pager';

interface Q { q: string; status: string }
const mk = (fetch: (q: Q, page: number, size: number) => Promise<Paged<number>>, onRows?: (r: number[]) => void) =>
  new ServerPager<number, Q>(fetch, { q: '', status: 'all' }, { pageSize: 10, onRows });

describe('ServerPager', () => {
  it('reload() fetches the current 1-based page with the query and exposes rows + total', async () => {
    const fetch = vi.fn(async () => ({ items: [1, 2], total: 95 }));
    const p = mk(fetch);
    await p.setPage(3, 10);
    expect(fetch).toHaveBeenCalledWith({ q: '', status: 'all' }, 4, 10);
    expect(p.rows()).toEqual([1, 2]);
    expect(p.total()).toBe(95);
    expect(p.loadedOnce()).toBe(true);
    expect(p.loading()).toBe(false);
  });

  it('setQuery goes back to page 1; an unchanged query does not fetch', async () => {
    const fetch = vi.fn(async () => ({ items: [1], total: 50 }));
    const p = mk(fetch);
    await p.setPage(4, 10);
    await p.setQuery({ q: 'a' });
    expect(p.pageIndex()).toBe(0);
    expect(fetch).toHaveBeenLastCalledWith({ q: 'a', status: 'all' }, 1, 10);
    fetch.mockClear();
    await p.setQuery({ q: 'a' });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('a changed page size is used by the fetch; onRows receives every page', async () => {
    const seen: number[][] = [];
    const fetch = vi.fn(async () => ({ items: [7], total: 7 }));
    const p = mk(fetch, (r) => seen.push(r));
    await p.setPage(0, 50);
    expect(fetch).toHaveBeenCalledWith({ q: '', status: 'all' }, 1, 50);
    expect(p.pageSize()).toBe(50);
    expect(seen).toEqual([[7]]);
  });

  it('an older response never overwrites a newer one', async () => {
    const resolvers: Array<(v: Paged<number>) => void> = [];
    const p = mk(() => new Promise<Paged<number>>((res) => resolvers.push(res)));
    const first = p.setQuery({ q: 'a' });
    const second = p.setQuery({ q: 'ab' });
    resolvers[1]({ items: [2], total: 1 });
    await second;
    resolvers[0]({ items: [1], total: 99 });
    await first;
    expect(p.rows()).toEqual([2]);
    expect(p.total()).toBe(1);
    expect(p.loading()).toBe(false);
  });

  it('an empty page past the end falls back to the last page', async () => {
    const fetch = vi.fn(async (_q: Q, page: number) => (page > 2 ? { items: [], total: 15 } : { items: [page], total: 15 }));
    const p = mk(fetch);
    await p.setPage(4, 10);
    expect(p.pageIndex()).toBe(1);
    expect(p.rows()).toEqual([2]);
  });

  it('a failed fetch keeps the rows shown, flags failed and stops loading', async () => {
    let fail = false;
    const p = mk(async () => { if (fail) throw new Error('x'); return { items: [1], total: 1 }; });
    await p.reload();
    fail = true;
    await p.reload();
    expect(p.failed()).toBe(true);
    expect(p.rows()).toEqual([1]);
    expect(p.loading()).toBe(false);
  });
});

describe('debounced', () => {
  it('fires once ~300ms after the last call with the last arguments; cancel() drops it', () => {
    vi.useFakeTimers();
    const fn = vi.fn();
    const d = debounced(fn, 300);
    d('a'); vi.advanceTimersByTime(200); d('ab'); vi.advanceTimersByTime(299);
    expect(fn).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith('ab');
    d('x'); d.cancel(); vi.advanceTimersByTime(1000);
    expect(fn).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });
});
