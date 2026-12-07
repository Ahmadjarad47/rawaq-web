import { EnvironmentProviders, inject, makeEnvironmentProviders } from '@angular/core';
import { PURCHASE_ORDERS } from '../ports/purchasing.tokens';
import { STOCK_ITEMS, STOCK_MOVES, VOUCHERS } from '../ports/tokens';
import { FeedRepository } from './feed-repository';
import { InventoryApi } from './inventory.api';

/**
 * Inventory over the API: reads (every page of stock, vouchers and purchase orders; the latest page of the move ledger) come through the repositories,
 * writes are facade commands (StockFacade / VouchersFacade / PurchasingFacade) with If-Match whose answer replaces the stored entity.
 */
export function provideInventoryHttp(): EnvironmentProviders {
  return makeEnvironmentProviders([
    { provide: STOCK_ITEMS, useFactory: () => { const a = inject(InventoryApi); return new FeedRepository(() => a.listStock()); } },
    { provide: STOCK_MOVES, useFactory: () => { const a = inject(InventoryApi); return new FeedRepository(() => a.moves({ limit: 200 }, 200)); } },
    { provide: VOUCHERS, useFactory: () => { const a = inject(InventoryApi); return new FeedRepository(() => a.listVouchers()); } },
    { provide: PURCHASE_ORDERS, useFactory: () => { const a = inject(InventoryApi); return new FeedRepository(() => a.listPos()); } },
  ]);
}
