import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { EnvironmentProviders, makeEnvironmentProviders } from '@angular/core';
import { authInterceptor } from '../../core/auth/auth.interceptor';
import { provideSiteTracker } from '../analytics/site-tracker';
import { provideBomMock } from '../mock/bom.providers';
import { provideDeliveryMock } from '../mock/delivery.providers';
import { provideLookupsMock } from '../mock/lookups.providers';
import { provideMockData } from '../mock/mock.providers';
import { provideProductionMock } from '../mock/production.providers';
import { providePurchasingMock } from '../mock/purchasing.providers';
import { provideQualityMock } from '../mock/quality.providers';
import { provideQuotesMock } from '../mock/quotes.providers';
import { provideUsersMock } from '../mock/users.providers';
import { provideCatalogHttp } from './catalog.providers';
import { provideCrmHttp } from './crm.providers';
import { provideIdentityHttp } from './identity.providers';
import { provideInventoryHttp } from './inventory.providers';
import { provideMasterDataHttp } from './masterdata.providers';
import { provideOperationsHttp } from './operations.providers';
import { provideOrdersHttp } from './orders.providers';
import { provideQuotesHttp } from './quotes.providers';
import { timeoutInterceptor } from './timeout.interceptor';

/** which module groups already live on the API and so must not get their mock repositories (http mode) */
export interface MockSkip { users?: boolean; masterData?: boolean; catalog?: boolean; crm?: boolean; quotes?: boolean; orders?: boolean; inventory?: boolean; operations?: boolean }

/** the mock provider groups (localStorage repositories); `skip` leaves the tokens of modules that are on the API to their http providers */
export function provideAllMockData(skip: MockSkip = {}): EnvironmentProviders {
  return makeEnvironmentProviders([
    provideMockData([...(skip.catalog ? (['products', 'costs'] as const) : []), ...(skip.crm ? (['customers', 'contacts', 'activities'] as const) : []), ...(skip.orders ? (['orders'] as const) : []), ...(skip.inventory ? (['stock', 'stock-moves', 'vouchers'] as const) : [])]),
    ...(skip.catalog ? [] : [provideBomMock()]),
    ...(skip.inventory ? [] : [providePurchasingMock()]),
    ...(skip.operations ? [] : [provideProductionMock(), provideQualityMock(), provideDeliveryMock()]),
    ...(skip.quotes ? [] : [provideQuotesMock()]),
    ...(skip.users ? [] : [provideUsersMock()]),
    ...(skip.masterData ? [] : [provideLookupsMock()]),
  ]);
}

/**
 * HTTP data layer. Identity, master data, the catalog, CRM (customers, contacts, activities), quotes, orders, inventory (stock, moves, vouchers, purchase orders, BOMs) and operations (stations, production load/queue, inspections, teams, jobs) are live on the API; the reports (insights: dashboard, profit, aging, quality, delivery) and the public ETA snapshot are read-only `InsightsApi` calls (no repositories); every other collection still resolves to
 * its mock repository until its backend part lands. Modules are switched one by one, see src/app/data/http/README.md.
 */
export function provideHttpData(): EnvironmentProviders {
  return makeEnvironmentProviders([
    provideHttpClient(withFetch(), withInterceptors([authInterceptor, timeoutInterceptor])),
    // TODO(per module): swap a mock group for HttpRepository providers; keep the rest on mocks until its backend part lands
    provideIdentityHttp(),
    provideMasterDataHttp(),
    provideCatalogHttp(),
    provideCrmHttp(),
    provideQuotesHttp(),
    provideOrdersHttp(),
    provideInventoryHttp(),
    provideOperationsHttp(),
    // anonymous page-view beacons of the public site (browser only, DNT/GPC respected)
    provideSiteTracker(),
    provideAllMockData({ users: true, masterData: true, catalog: true, crm: true, quotes: true, orders: true, inventory: true, operations: true }),
  ]);
}
