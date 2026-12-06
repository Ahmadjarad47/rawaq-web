import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { EnvironmentProviders, makeEnvironmentProviders } from '@angular/core';
import { authInterceptor } from '../../core/auth/auth.interceptor';
import { provideBomMock } from '../mock/bom.providers';
import { provideDeliveryMock } from '../mock/delivery.providers';
import { provideLookupsMock } from '../mock/lookups.providers';
import { provideMockData } from '../mock/mock.providers';
import { provideProductionMock } from '../mock/production.providers';
import { providePurchasingMock } from '../mock/purchasing.providers';
import { provideQualityMock } from '../mock/quality.providers';
import { provideQuotesMock } from '../mock/quotes.providers';
import { provideUsersMock } from '../mock/users.providers';
import { provideIdentityHttp } from './identity.providers';

/** the 9 mock provider groups (localStorage repositories); skipUsers leaves the identity tokens to provideIdentityHttp() */
export function provideAllMockData(skipUsers = false): EnvironmentProviders {
  return makeEnvironmentProviders([
    provideMockData(),
    provideBomMock(),
    providePurchasingMock(),
    provideProductionMock(),
    provideQualityMock(),
    provideDeliveryMock(),
    provideQuotesMock(),
    ...(skipUsers ? [] : [provideUsersMock()]),
    provideLookupsMock(),
  ]);
}

/**
 * HTTP data layer. Identity (users, roles, sessions, audit, auth) is live on the API; every other collection still resolves to
 * its mock repository until its backend part lands. Modules are switched one by one, see src/app/data/http/README.md.
 */
export function provideHttpData(): EnvironmentProviders {
  return makeEnvironmentProviders([
    provideHttpClient(withFetch(), withInterceptors([authInterceptor])),
    // TODO(per module): swap a mock group for HttpRepository providers; keep the rest on mocks until its backend part lands
    provideIdentityHttp(),
    provideAllMockData(true),
  ]);
}
