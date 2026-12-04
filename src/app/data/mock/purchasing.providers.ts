import { EnvironmentProviders, makeEnvironmentProviders } from '@angular/core';
import { PURCHASE_ORDERS } from '../ports/purchasing.tokens';
import { LocalRepository } from './local-repository';

export function providePurchasingMock(): EnvironmentProviders {
  return makeEnvironmentProviders([{ provide: PURCHASE_ORDERS, useValue: new LocalRepository('purchase-orders', () => import('./purchasing.seed').then((m) => m.seedPurchaseOrders())) }]);
}
