import { RenderMode, ServerRoute } from '@angular/ssr';
import { DATA_MODE } from './data/data.config';
import { seedProducts } from './data/mock/seed';

/**
 * Prerender params of `/doors/:id`. http builds read the public catalogue from the API (`RAWAQ_API_URL`, default http://localhost:5055),
 * one page per product slug (the id would work too); when the API is unreachable at build time the seed catalogue is used instead
 * so the build never fails because of it. Mock builds (demo/share) use the seed.
 */
export const doorParams = async (): Promise<{ id: string }[]> => {
  const seed = () => seedProducts().filter((p) => p.active).map((p) => ({ id: p.id }));
  if (DATA_MODE !== 'http') return seed();
  try {
    const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;
    const base = (env?.['RAWAQ_API_URL'] || 'http://localhost:5055').replace(/\/+$/, '');
    const r = await fetch(`${base}/api/v1/public/products`, { signal: AbortSignal.timeout(8000), headers: { accept: 'application/json' } });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const list = (await r.json()) as { id: string; slug?: string }[];
    if (!Array.isArray(list) || !list.length) throw new Error('empty catalogue');
    return list.map((p) => ({ id: p.slug || p.id }));
  } catch (e) {
    console.warn('[rawaq] prerender: public products unavailable, falling back to the seed catalogue:', (e as Error).message);
    return seed();
  }
};

/**
 * SSG: the public site is prerendered at build time, the admin and dev tools stay client-rendered.
 * Static output (outputMode "static") → per-route index.html + index.csr.html as the SPA fallback.
 */
export const serverRoutes: ServerRoute[] = [
  { path: 'admin', renderMode: RenderMode.Client },
  { path: 'admin/**', renderMode: RenderMode.Client },
  { path: 'dev/**', renderMode: RenderMode.Client },
  { path: 'd/:token', renderMode: RenderMode.Client },
  { path: 'review/:token', renderMode: RenderMode.Client },
  { path: 'track', renderMode: RenderMode.Client },
  { path: 'track/:token', renderMode: RenderMode.Client },
  { path: 'doors/:id', renderMode: RenderMode.Prerender, getPrerenderParams: doorParams },
  { path: '', renderMode: RenderMode.Prerender },
  { path: 'doors', renderMode: RenderMode.Prerender },
  { path: 'configurator', renderMode: RenderMode.Prerender },
  { path: 'projects', renderMode: RenderMode.Prerender },
  { path: 'contact', renderMode: RenderMode.Prerender },
  // the technician app (part 17): signed in, client rendered (the service worker serves its shell offline)
  { path: 'tech', renderMode: RenderMode.Client },
  { path: 'tech/**', renderMode: RenderMode.Client },
  { path: '**', renderMode: RenderMode.Client },
];
