import { Injectable, PLATFORM_ID, inject } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { PreloadingStrategy, Route, Router } from '@angular/router';
import { Observable, from, of } from 'rxjs';

/** the admin screens a signed-out (or not yet cleared) user sits on: nothing is preloaded there */
const GATE = /^\/admin\/(login|change-password|two-step)(?:[/?#]|$)/;

/** `navigator.connection` (Chromium): Data Saver or a 2G link means the user pays for every byte */
interface NetInfo { saveData?: boolean; effectiveType?: string }
const constrained = (): boolean => {
  const c = (navigator as Navigator & { connection?: NetInfo }).connection;
  return !!c && (c.saveData === true || /(^|-)2g$/.test(c.effectiveType ?? ''));
};

/** the next idle moment of the main thread (a short timeout where requestIdleCallback is missing, e.g. Safari) */
const idle = (): Promise<void> =>
  new Promise((r) => (typeof requestIdleCallback === 'function' ? requestIdleCallback(() => r(), { timeout: 3000 }) : setTimeout(r, 300)));

/**
 * Preloads only routes marked `data: { preload: true }` (the admin pages), and only once the user is inside the
 * signed-in admin, so a tab click never waits for its chunk, while the public site and the login screen never download
 * admin pages. The router asks again after every navigation, so the pages follow right after sign-in.
 * Chunks load one at a time in idle moments (they never compete with the page being opened), and not at all on Data Saver / 2G.
 */
@Injectable({ providedIn: 'root' })
export class AdminPreloading implements PreloadingStrategy {
  private readonly router = inject(Router);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private queue: Promise<unknown> = Promise.resolve();

  preload(route: Route, load: () => Observable<unknown>): Observable<unknown> {
    const url = this.router.url;
    if (!this.browser || !route.data?.['preload'] || !url.startsWith('/admin') || GATE.test(url) || constrained()) return of(null);
    const run = this.queue.then(idle).then(
      () =>
        new Promise<unknown>((resolve) =>
          load().subscribe({ complete: () => resolve(null), error: () => resolve(null) }),
        ),
    );
    this.queue = run;
    return from(run);
  }
}
