import { Injectable, computed, inject } from '@angular/core';
import { PURCHASE_ORDERS } from '../../../data/ports/purchasing.tokens';
import { EntityStore } from '../../../data/entity-store';
import { PurchaseOrder, isOpen, poTotal } from '../../../domain/purchasing/purchase-order';
import { newId, today } from '../../../domain/shared/dates';
import { StockFacade } from '../stock/stock.facade';

@Injectable({ providedIn: 'root' })
export class PurchasingFacade extends EntityStore<PurchaseOrder> {
  private readonly stock = inject(StockFacade);
  constructor() { super(inject(PURCHASE_ORDERS)); }
  readonly sorted = computed(() => [...this.items()].sort((a, b) => b.id.localeCompare(a.id)));
  readonly openValue = computed(() => this.items().filter(isOpen).reduce((s, p) => s + poTotal(p), 0));

  async setStatus(po: PurchaseOrder, status: PurchaseOrder['status']): Promise<void> { await this.save({ ...po, status }); }

  /** posts a stock 'in' movement for every line (ref = PO id) and marks the PO received */
  async receive(po: PurchaseOrder): Promise<void> {
    await this.stock.load();
    const date = today();
    for (const l of po.lines) {
      await this.stock.move({ id: newId('m'), itemId: l.itemId, kind: 'in', qty: l.qty, date, ref: po.id });
    }
    await this.save({ ...po, status: 'received' });
  }
}
