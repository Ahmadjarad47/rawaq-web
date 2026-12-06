import { ApplicationConfig, provideAppInitializer, provideBrowserGlobalErrorListeners } from '@angular/core';
import {
  provideRouter,
  withComponentInputBinding,
  withHashLocation,
  withInMemoryScrolling,
  withPreloading,
  withViewTransitions,
} from '@angular/router';
import { routes } from './app.routes';
import { AdminPreloading } from './core/admin-preloading';
import { DATA_MODE } from './data/data.config';
import { provideAllMockData, provideHttpData } from './data/http/http.providers';
import { loadMasterData } from './features/admin/setup/setup.facade';
import { provideClientHydration, withEventReplay, withIncrementalHydration } from '@angular/platform-browser';

/** the static share build (hosted inside a sandboxed page) routes on the hash: it opts in with <meta name="rawaq-hash-routing"> */
const hashRouting =
  typeof document !== 'undefined' && !!document.querySelector('meta[name="rawaq-hash-routing"]');

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(
      routes,
      ...(hashRouting ? [withHashLocation()] : []),
      withComponentInputBinding(),
      withPreloading(AdminPreloading),
      withInMemoryScrolling({ scrollPositionRestoration: 'enabled' }),
      withViewTransitions({
        onViewTransitionCreated: ({ transition, from, to }) => {
          /* first load: there is no old page to cross-fade from, and the transition would keep the screen blank while the lazy route loads (seconds on a phone) */ if (
            !from.firstChild ||
            /* dashboard tabs switch instantly: no frozen cross-fade between admin pages */
            (from.firstChild.routeConfig?.path === 'admin' && to.firstChild?.routeConfig?.path === 'admin')
          )
            transition.skipTransition();
          for (const p of [transition.ready, transition.finished, transition.updateCallbackDone])
            p?.catch(() => {
              /* aborted while the tab is hidden: harmless */
            });
        },
      }),
    ),
    // build-time switch: data.config.ts ('http'); the demo/share builds replace it with data.config.mock.ts
    DATA_MODE === 'http' ? provideHttpData() : provideAllMockData(),
    provideAppInitializer(loadMasterData),
    provideClientHydration(withEventReplay(), withIncrementalHydration()),
  ],
};
