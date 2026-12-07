import { Injectable, computed, inject } from '@angular/core';
import { StockFacade } from '../admin/stock/stock.facade';
import { OrdersFacade } from '../admin/orders/orders.facade';
import { StockItem } from '../../domain/stock/stock';
import { Order, doorCount, isActive } from '../../domain/orders/order';
import { EtaSnapshot, defaultSnapshot } from '../../domain/planning/eta-engine';
import { IsoDate, today } from '../../domain/shared/dates';

/** Mock stock item id → ETA material key (the API's items carry `materialKey` themselves). Items without one are not constraints. */
export const STOCK_TO_MATERIAL: Record<string, string> = {
  k1: 'profile_white', k2: 'profile_grey', k3: 'board_wpc', k4: 'film_walnut', k5: 'film_oak', k6: 'film_black',
  k7: 'hinges', k8: 'lock', k9: 'handle', k10: 'glass', k14: 'edge',
};

/** Share of an order's doors still waiting in front of the bottleneck station, by current stage. */
const QUEUE_WEIGHT_BY_STAGE: Record<number, number> = { 0: 1, 1: 0.5 };

/** Pure: converts live stock + orders into the engine's snapshot (capacity / times use the engine constants). */
export const buildSnapshot = (stock: StockItem[], orders: Order[], day: IsoDate = today()): EtaSnapshot => {
  const levels: Record<string, number> = {};
  const mins: Record<string, number> = {};
  for (const k of stock) {
    const m = k.materialKey ?? STOCK_TO_MATERIAL[k.id];
    if (!m || !k.active) continue;
    levels[m] = k.qty;
    mins[m] = k.min;
  }
  const queue = orders
    .filter(isActive)
    .reduce((s, o) => s + doorCount(o) * (QUEUE_WEIGHT_BY_STAGE[o.stage] ?? 0), 0);
  return defaultSnapshot(day, { stock: levels, minStock: mins, openOrdersLoad: Math.round(queue) });
};

@Injectable({ providedIn: 'root' })
export class SnapshotAdapter {
  private readonly stock = inject(StockFacade);
  private readonly orders = inject(OrdersFacade);
  readonly ready = computed(() => this.stock.loaded() && this.orders.loaded());
  readonly snapshot = computed(() => buildSnapshot(this.stock.items(), this.orders.items(), today()));
  load(): Promise<unknown> { return Promise.all([this.stock.load(), this.orders.load()]); }
}
