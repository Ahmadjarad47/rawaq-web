import { EnvironmentProviders, inject, makeEnvironmentProviders } from '@angular/core';
import { ORDERS } from '../ports/tokens';
import { FeedRepository } from './feed-repository';
import { OrdersApi } from './orders.api';

/** Orders over the API: the list (all pages, rows without lines) is read through the repository; writes are facade commands (OrdersFacade) with If-Match. */
export function provideOrdersHttp(): EnvironmentProviders {
  return makeEnvironmentProviders([{ provide: ORDERS, useFactory: () => { const a = inject(OrdersApi); return new FeedRepository(() => a.listAll()); } }]);
}
