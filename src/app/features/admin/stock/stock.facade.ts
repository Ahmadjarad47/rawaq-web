import { Injectable, computed, inject } from '@angular/core';
import { STOCK_ITEMS, STOCK_MOVES } from '../../../data/ports/tokens';
import { EntityStore } from '../../../data/entity-store';
import { StockItem, StockMove, stockLevel } from '../../../domain/stock/stock';

@Injectable({ providedIn: 'root' })
export class StockFacade extends EntityStore<StockItem> {
  private readonly moveRepo = inject(STOCK_MOVES);
  constructor() { super(inject(STOCK_ITEMS)); }
  readonly alerts = computed(() => this.items().filter((k) => k.active && stockLevel(k) !== 'ok'));
  readonly value = computed(() => this.items().reduce((s, k) => s + k.qty * k.cost, 0));
  listMoves(): Promise<StockMove[]> { return this.moveRepo.list(); }
  /** applies a movement to the item quantity and records it */
  async move(m: StockMove): Promise<void> {
    const item = this.byId(m.itemId);
    if (!item) return;
    const delta = m.kind === 'in' ? m.qty : m.kind === 'out' ? -m.qty : m.qty - item.qty;
    await this.save({ ...item, qty: Math.max(0, item.qty + delta) });
    await this.moveRepo.save(m);
  }
}
