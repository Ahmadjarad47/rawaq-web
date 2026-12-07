import { EnvironmentProviders, makeEnvironmentProviders } from '@angular/core';
import { ORDERS } from '../ports/tokens';
import { Order } from '../../domain/orders/order';
import { FeedRepository } from './feed-repository';

/** Orders over the API: the repository is an empty feed on purpose (never loads the table); OrdersFacade pages the list from the server (`OrdersApi.list`) and sends the writes (If-Match). */
export function provideOrdersHttp(): EnvironmentProviders {
  return makeEnvironmentProviders([{ provide: ORDERS, useFactory: () => new FeedRepository<Order>(async () => []) }]);
}
