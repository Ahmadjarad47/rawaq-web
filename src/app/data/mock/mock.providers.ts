import { EnvironmentProviders, makeEnvironmentProviders } from '@angular/core';
import * as T from '../ports/tokens';
import { LocalRepository } from './local-repository';

/** Swap this for provideHttpData() when the .NET API exists — features never notice. */
export function provideMockData(): EnvironmentProviders {
  return makeEnvironmentProviders([
    { provide: T.CUSTOMERS, useValue: new LocalRepository('customers', () => import('./seed').then((m) => m.seedCustomers())) },
    { provide: T.PRODUCTS, useValue: new LocalRepository('products', () => import('./seed').then((m) => m.seedProducts())) },
    { provide: T.ORDERS, useValue: new LocalRepository('orders', () => import('./seed').then((m) => m.seedOrders())) },
    { provide: T.STOCK_ITEMS, useValue: new LocalRepository('stock', () => import('./seed').then((m) => m.seedStock())) },
    { provide: T.STOCK_MOVES, useValue: new LocalRepository('stock-moves', () => import('./seed').then((m) => m.seedMoves())) },
    { provide: T.VOUCHERS, useValue: new LocalRepository('vouchers', () => import('./seed').then((m) => m.seedVouchers())) },
    { provide: T.CONTACTS, useValue: new LocalRepository('contacts', () => import('./seed').then((m) => m.seedContacts())) },
    { provide: T.COST_PROFILES, useValue: new LocalRepository('costs', () => import('./seed').then((m) => m.seedCosts())) },
    { provide: T.ACTIVITIES, useValue: new LocalRepository('activities', () => import('./seed').then((m) => m.seedActivities())) },
  ]);
}
