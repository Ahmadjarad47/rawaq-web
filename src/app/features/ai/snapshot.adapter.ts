import { Injectable, computed, inject, signal } from '@angular/core';
import { DATA_MODE } from '../../data/data.config';
import { InsightsApi } from '../../data/http/insights.api';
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
  const lead: Record<string, number> = {};
  for (const k of stock) {
    const m = k.materialKey ?? STOCK_TO_MATERIAL[k.id];
    if (!m || !k.active) continue;
    levels[m] = k.qty;
    mins[m] = k.min;
    if (k.leadDays !== undefined) lead[m] = k.leadDays;
  }
  const queue = orders
    .filter(isActive)
    .reduce((s, o) => s + doorCount(o) * (QUEUE_WEIGHT_BY_STAGE[o.stage] ?? 0), 0);
  const base = defaultSnapshot(day);
  return defaultSnapshot(day, { stock: levels, minStock: mins, openOrdersLoad: Math.round(queue), supplierLeadDays: { ...base.supplierLeadDays, ...lead } });
};

const HTTP = DATA_MODE === 'http';

/**
 * The engine's snapshot for the public pages and the admin ETA panel.
 * http: ONE anonymous GET /public/eta-snapshot (stock levels per material key, queue load, station capacity, minutes per door; plus working days, planning rules, per-key lead times and per-product BOMs) — the public site never loads stock or orders. mock: derived from the local stock + orders.
 */
@Injectable({ providedIn: 'root' })
export class SnapshotAdapter {
  private readonly insights = HTTP ? inject(InsightsApi) : null;
  private readonly stock = HTTP ? null : inject(StockFacade);
  private readonly orders = HTTP ? null : inject(OrdersFacade);
  private readonly remote = signal<EtaSnapshot>(defaultSnapshot(today()));
  private readonly remoteReady = signal(false);
  private httpLoad?: Promise<void>;
  readonly ready = computed(() => (this.insights ? this.remoteReady() : this.stock!.loaded() && this.orders!.loaded()));
  readonly snapshot = computed(() => (this.insights ? this.remote() : buildSnapshot(this.stock!.items(), this.orders!.items(), today())));

  load(): Promise<unknown> {
    const api = this.insights;
    if (!api) return Promise.all([this.stock!.load(), this.orders!.load()]);
    // an unreachable API keeps the engine defaults (no stock constraint) instead of blocking the page
    return (this.httpLoad ??= api.etaSnapshot().then((s) => this.remote.set(s), () => undefined).finally(() => this.remoteReady.set(true)));
  }
}
