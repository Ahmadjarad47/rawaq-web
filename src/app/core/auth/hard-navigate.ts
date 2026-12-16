import { isPlatformBrowser } from '@angular/common';
import { InjectionToken, PLATFORM_ID, inject } from '@angular/core';

/**
 * Full page load (browser only). Sign-out / revocation must drop every in-memory store (facades are root singletons and EntityStore.load is memoized),
 * otherwise the next person to sign in on this tab would see the previous user's data. Overridable in tests.
 */
export const HARD_NAVIGATE = new InjectionToken<(url: string) => void>('HARD_NAVIGATE', {
  providedIn: 'root',
  factory: () => {
    const browser = isPlatformBrowser(inject(PLATFORM_ID));
    return (url) => { if (browser) location.assign(url); };
  },
});
