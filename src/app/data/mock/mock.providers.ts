import { EnvironmentProviders, makeEnvironmentProviders } from '@angular/core';
import * as T from '../ports/tokens';
import { LocalRepository } from './local-repository';

/** Swap this for provideHttpData() when the .NET API exists — features never notice. */
export type MockSkipKey = 'products' | 'costs' | 'customers' | 'contacts' | 'activities' | 'orders' | 'stock' | 'stock-moves' | 'vouchers';
export function provideMockData(skip: readonly MockSkipKey[] = []): EnvironmentProviders {
  const skipped = (k: MockSkipKey) => skip.includes(k);
  return makeEnvironmentProviders([
    ...(skipped('customers') ? [] : [{ provide: T.CUSTOMERS, useValue: new LocalRepository('customers', () => import('./seed').then((m) => m.seedCustomers())) }]),
    ...(skipped('products') ? [] : [{ provide: T.PRODUCTS, useValue: new LocalRepository('products', () => import('./seed').then((m) => m.seedProducts())) }]),
    ...(skipped('orders') ? [] : [{ provide: T.ORDERS, useValue: new LocalRepository('orders', () => import('./seed').then((m) => m.seedOrders())) }]),
    ...(skipped('stock') ? [] : [{ provide: T.STOCK_ITEMS, useValue: new LocalRepository('stock', () => import('./seed').then((m) => m.seedStock())) }]),
    ...(skipped('stock-moves') ? [] : [{ provide: T.STOCK_MOVES, useValue: new LocalRepository('stock-moves', () => import('./seed').then((m) => m.seedMoves())) }]),
    ...(skipped('vouchers') ? [] : [{ provide: T.VOUCHERS, useValue: new LocalRepository('vouchers', () => import('./seed').then((m) => m.seedVouchers())) }]),
    ...(skipped('contacts') ? [] : [{ provide: T.CONTACTS, useValue: new LocalRepository('contacts', () => import('./seed').then((m) => m.seedContacts())) }]),
    ...(skipped('costs') ? [] : [{ provide: T.COST_PROFILES, useValue: new LocalRepository('costs', () => import('./seed').then((m) => m.seedCosts())) }]),
    ...(skipped('activities') ? [] : [{ provide: T.ACTIVITIES, useValue: new LocalRepository('activities', () => import('./seed').then((m) => m.seedActivities())) }]),
  ]);
}
