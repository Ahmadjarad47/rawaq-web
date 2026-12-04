import { RenderMode, ServerRoute } from '@angular/ssr';
import { seedProducts } from './data/mock/seed';

/**
 * SSG: the public site is prerendered at build time, the admin and dev tools stay client-rendered.
 * Static output (outputMode "static") → per-route index.html + index.csr.html as the SPA fallback.
 */
export const serverRoutes: ServerRoute[] = [
  { path: 'admin', renderMode: RenderMode.Client },
  { path: 'admin/**', renderMode: RenderMode.Client },
  { path: 'dev/**', renderMode: RenderMode.Client },
  {
    path: 'doors/:id',
    renderMode: RenderMode.Prerender,
    getPrerenderParams: async () => seedProducts().filter((p) => p.active).map((p) => ({ id: p.id })),
  },
  { path: '', renderMode: RenderMode.Prerender },
  { path: 'doors', renderMode: RenderMode.Prerender },
  { path: 'configurator', renderMode: RenderMode.Prerender },
  { path: 'projects', renderMode: RenderMode.Prerender },
  { path: 'contact', renderMode: RenderMode.Prerender },
  { path: '**', renderMode: RenderMode.Client },
];
