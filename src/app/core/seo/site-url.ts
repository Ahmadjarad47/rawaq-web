import { DOCUMENT } from '@angular/common';
import { InjectionToken, inject } from '@angular/core';

export const DEFAULT_SITE_URL = 'https://rawaqkw.com';

/**
 * Public origin used for canonical / Open Graph / JSON-LD URLs (no trailing slash).
 * Server (prerender): provided from RAWAQ_SITE_URL in app.config.server.ts. Browser: taken from the prerendered canonical link.
 */
export const SITE_URL = new InjectionToken<string>('SITE_URL', {
  providedIn: 'root',
  factory: () => {
    const href = inject(DOCUMENT).querySelector<HTMLLinkElement>('link[rel="canonical"]')?.getAttribute('href');
    if (href) { try { return new URL(href).origin; } catch { /* fall through */ } }
    return DEFAULT_SITE_URL;
  },
});
