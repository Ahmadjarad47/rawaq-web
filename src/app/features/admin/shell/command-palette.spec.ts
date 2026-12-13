import { ElementRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialogRef } from '@angular/material/dialog';
import { Router } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../../../core/auth/auth.service';
import { I18n } from '../../../core/i18n/i18n.service';
import { SearchApi } from '../../../data/http/search.api';
import { PaletteRow, SearchResult } from '../../../domain/search/search';
import { CommandPalette } from './command-palette';

type Palette = {
  q(): string; loading(): boolean; failed(): boolean; note(): string | null; active(): number; activeId(): string | null;
  sections(): { key: string; rows: { row: PaletteRow }[] }[];
  onInput(e: Event): void; onKey(e: KeyboardEvent): void; choose(r: PaletteRow): void; clearRecent(): void;
};

const result = (q: string, id = 'o1'): SearchResult => ({
  q,
  groups: [
    { type: 'orders', more: true, hits: [{ type: 'order', id, title: 'ORD-2026-00042', subtitle: 'احمد · فيلا', status: 'pending', route: `/admin/orders?open=${id}`, match: 'exact' }] },
    { type: 'customers', more: false, hits: [{ type: 'customer', id: 'c1', title: 'أحمد العنزي', route: '/admin/customers?open=c1', match: 'contains' }] },
  ],
});
const input = (value: string): Event => ({ target: { value } }) as unknown as Event;
const key = (k: string): KeyboardEvent => ({ key: k, preventDefault: vi.fn() }) as unknown as KeyboardEvent;

describe('CommandPalette', () => {
  const api = { search: vi.fn() };
  const close = vi.fn();
  const navigateByUrl = vi.fn();
  let perms: Set<string>;
  const make = (): Palette => {
    TestBed.configureTestingModule({ providers: [
      I18n,
      { provide: SearchApi, useValue: api },
      { provide: MatDialogRef, useValue: { close } },
      { provide: Router, useValue: { navigateByUrl } },
      { provide: AuthService, useValue: { can: (k: string) => perms.has(k), currentUser: () => ({ id: 'u1' }) } },
      { provide: ElementRef, useValue: new ElementRef(document.createElement('div')) },
    ] });
    return TestBed.runInInjectionContext(() => new CommandPalette()) as unknown as Palette;
  };
  const keys = (p: Palette): string[] => p.sections().map((s) => s.key);

  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    api.search.mockReset(); close.mockReset(); navigateByUrl.mockReset();
    perms = new Set(['orders.view', 'orders.create', 'customers.view', 'quotes.view']);
  });
  afterEach(() => { vi.useRealTimers(); TestBed.resetTestingModule(); });

  it('without text shows the quick actions and the pages the user may open', () => {
    const p = make();
    expect(keys(p)).toEqual(['actions', 'pages']);
    const actions = p.sections()[0].rows.map((r) => (r.row.kind === 'link' ? r.row.link.route : ''));
    expect(actions).toEqual(['/admin/orders?new=1', '/configurator']);
    const pages = p.sections()[1].rows.map((r) => (r.row.kind === 'link' ? r.row.link.route : ''));
    expect(pages).toContain('/admin/orders');
    expect(pages).toContain('/admin/surveys');
    expect(pages).not.toContain('/admin/stock');
  });

  it('asks the server 250 ms after the last key, once, and only from two characters', async () => {
    api.search.mockResolvedValue(result('ord'));
    const p = make();
    p.onInput(input('o'));
    await vi.advanceTimersByTimeAsync(400);
    expect(api.search).not.toHaveBeenCalled();
    expect(p.note()).not.toBeNull();
    p.onInput(input('or'));
    p.onInput(input('ord'));
    await vi.advanceTimersByTimeAsync(200);
    expect(api.search).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(100);
    expect(api.search).toHaveBeenCalledTimes(1);
    expect(api.search).toHaveBeenCalledWith('ord');
    expect(keys(p).slice(0, 2)).toEqual(['g-orders', 'g-customers']);
  });

  it('keeps the newest answer when an older one arrives late', async () => {
    let slow!: (r: SearchResult) => void;
    api.search.mockImplementationOnce(() => new Promise<SearchResult>((r) => { slow = r; }));
    api.search.mockResolvedValueOnce(result('ahmad', 'new'));
    const p = make();
    p.onInput(input('ah'));
    await vi.advanceTimersByTimeAsync(300);
    p.onInput(input('ahmad'));
    await vi.advanceTimersByTimeAsync(300);
    slow(result('ah', 'old'));
    await vi.advanceTimersByTimeAsync(0);
    const first = p.sections()[0].rows[0].row;
    expect(first.kind === 'hit' && first.hit.id).toBe('new');
    expect(p.loading()).toBe(false);
  });

  it('walks the rows with the arrow keys and opens the active one with Enter, remembering it', async () => {
    api.search.mockResolvedValue(result('ORD-2026-00042'));
    const p = make();
    p.onInput(input('ORD-2026-00042'));
    await vi.advanceTimersByTimeAsync(300);
    expect(p.active()).toBe(0);
    p.onKey(key('ArrowDown'));
    expect(p.activeId()).toBe('pm-orders');
    p.onKey(key('ArrowUp'));
    p.onKey(key('Enter'));
    expect(close).toHaveBeenCalled();
    expect(navigateByUrl).toHaveBeenCalledWith('/admin/orders?open=o1');
    const stored = JSON.parse(localStorage.getItem('rawaq:search:recent:u1') ?? '{}');
    expect(stored.queries).toEqual(['ORD-2026-00042']);
    expect(stored.hits[0].id).toBe('o1');
  });

  it('shows the history when the box is empty, and clears it', () => {
    localStorage.setItem('rawaq:search:recent:u1', JSON.stringify({ queries: ['احمد'], hits: [{ type: 'order', id: 'o9', title: 'ORD-1', route: '/admin/orders?open=o9' }] }));
    const p = make();
    expect(keys(p)).toEqual(['recent', 'recent-hits', 'actions', 'pages']);
    p.clearRecent();
    expect(keys(p)).toEqual(['actions', 'pages']);
    expect(localStorage.getItem('rawaq:search:recent:u1')).toBe(JSON.stringify({ queries: [], hits: [] }));
  });

  it('filters the actions and pages by the text in either language', async () => {
    api.search.mockResolvedValue({ q: 'x', groups: [] });
    const p = make();
    p.onInput(input('Orders'));
    await vi.advanceTimersByTimeAsync(300);
    const routes = p.sections().flatMap((s) => s.rows.map((r) => (r.row.kind === 'link' ? r.row.link.route : '')));
    expect(routes).toContain('/admin/orders');
    expect(routes).not.toContain('/admin/customers');
    p.onInput(input('العملاء'));
    await vi.advanceTimersByTimeAsync(300);
    expect(p.sections().flatMap((s) => s.rows.map((r) => (r.row.kind === 'link' ? r.row.link.route : '')))).toContain('/admin/customers');
  });

  it('says so when the search fails', async () => {
    api.search.mockRejectedValue(new Error('down'));
    const p = make();
    p.onInput(input('احمد'));
    await vi.advanceTimersByTimeAsync(300);
    expect(p.failed()).toBe(true);
    expect(p.note()).toBeTruthy();
  });
});
