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
import { provideMockData } from './data/mock/mock.providers';
import { provideBomMock } from './data/mock/bom.providers';
import { providePurchasingMock } from './data/mock/purchasing.providers';
import { provideProductionMock } from './data/mock/production.providers';
import { provideQualityMock } from './data/mock/quality.providers';
import { provideDeliveryMock } from './data/mock/delivery.providers';
import { provideQuotesMock } from './data/mock/quotes.providers';
import { provideUsersMock } from './data/mock/users.providers';
import { provideLookupsMock } from './data/mock/lookups.providers';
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
    provideMockData(), // → provideHttpData() once the .NET API is ready
    provideBomMock(),
    providePurchasingMock(),
    provideProductionMock(),
    provideQualityMock(),
    provideDeliveryMock(),
    provideQuotesMock(),
    provideUsersMock(),
    provideLookupsMock(),
    provideAppInitializer(loadMasterData),
    provideClientHydration(withEventReplay(), withIncrementalHydration()),
  ],
};
