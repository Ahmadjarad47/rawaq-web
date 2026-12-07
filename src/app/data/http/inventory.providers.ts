import { EnvironmentProviders, inject, makeEnvironmentProviders } from '@angular/core';
import { PURCHASE_ORDERS } from '../ports/purchasing.tokens';
import { STOCK_ITEMS, STOCK_MOVES, VOUCHERS } from '../ports/tokens';
import { FeedRepository } from './feed-repository';
import { InventoryApi } from './inventory.api';

/**
 * Inventory over the API: reads (every page of stock, vouchers and purchase orders; the newest page of the move ledger; the item history pages through the cursor on demand) come through the repositories,
 * writes are facade commands (StockFacade / VouchersFacade / PurchasingFacade) with If-Match whose answer replaces the stored entity.
 */
export function provideInventoryHttp(): EnvironmentProviders {
  return makeEnvironmentProviders([
    { provide: STOCK_ITEMS, useFactory: () => { const a = inject(InventoryApi); return new FeedRepository(() => a.listStock()); } },
    { provide: STOCK_MOVES, useFactory: () => { const a = inject(InventoryApi); return new FeedRepository(async () => (await a.movesPage({ limit: 200 })).items); } },
    { provide: VOUCHERS, useFactory: () => { const a = inject(InventoryApi); return new FeedRepository(() => a.listVouchers()); } },
    { provide: PURCHASE_ORDERS, useFactory: () => { const a = inject(InventoryApi); return new FeedRepository(() => a.listPos()); } },
  ]);
}
