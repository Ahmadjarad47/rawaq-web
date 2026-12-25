import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { Observable, firstValueFrom } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminPreloading } from './admin-preloading';

describe('AdminPreloading', () => {
  const router = { url: '/' };
  let strategy: AdminPreloading;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [{ provide: Router, useValue: router }] });
    strategy = TestBed.inject(AdminPreloading);
  });
  afterEach(() => vi.unstubAllGlobals());

  const marked = { path: 'orders', data: { preload: true } };
  /** a chunk load that records when it started and finishes on demand */
  const chunk = (log: string[], name: string) => {
    let done!: () => void;
    const load = () => new Observable<unknown>((s) => { log.push('start ' + name); done = () => { log.push('end ' + name); s.complete(); }; });
    return { load, finish: () => done() };
  };
  const tick = () => new Promise((r) => setTimeout(r, 350));

  it('loads nothing on the public site, the login screen or the change-password screen', () => {
    const load = vi.fn(() => new Observable<unknown>());
    for (const url of ['/', '/doors', '/admin/login', '/admin/login?returnUrl=%2Fadmin', '/admin/change-password', '/admin/two-step']) {
      router.url = url;
      strategy.preload(marked, load).subscribe();
    }
    expect(load).not.toHaveBeenCalled();
  });

  it('loads only routes marked for preloading', () => {
    router.url = '/admin/dashboard';
    const load = vi.fn(() => new Observable<unknown>());
    strategy.preload({ path: 'x' }, load).subscribe();
    expect(load).not.toHaveBeenCalled();
  });

  it('inside the signed-in admin loads the chunks one at a time', async () => {
    router.url = '/admin/dashboard';
    const log: string[] = [];
    const a = chunk(log, 'a'), b = chunk(log, 'b');
    const pa = firstValueFrom(strategy.preload(marked, a.load));
    const pb = firstValueFrom(strategy.preload(marked, b.load));
    await tick();
    expect(log).toEqual(['start a']);
    a.finish();
    await pa;
    await tick();
    expect(log).toEqual(['start a', 'end a', 'start b']);
    b.finish();
    await pb;
  });

  it('skips preloading on Data Saver or a 2G connection', () => {
    router.url = '/admin/dashboard';
    const load = vi.fn(() => new Observable<unknown>());
    vi.stubGlobal('navigator', { ...navigator, connection: { saveData: true } });
    strategy.preload(marked, load).subscribe();
    vi.stubGlobal('navigator', { ...navigator, connection: { effectiveType: 'slow-2g' } });
    strategy.preload(marked, load).subscribe();
    expect(load).not.toHaveBeenCalled();
  });

  it('a failed chunk does not stop the queue', async () => {
    router.url = '/admin/dashboard';
    const bad = () => new Observable<unknown>((s) => s.error(new Error('offline')));
    await firstValueFrom(strategy.preload(marked, bad));
    const log: string[] = [];
    const c = chunk(log, 'c');
    const pc = firstValueFrom(strategy.preload(marked, c.load));
    await tick();
    expect(log).toEqual(['start c']);
    c.finish();
    await pc;
  });
});
