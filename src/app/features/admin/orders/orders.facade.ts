import { Injectable, computed, inject, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { DATA_MODE } from '../../../data/data.config';
import { ORDERS } from '../../../data/ports/tokens';
import { EntityStore } from '../../../data/entity-store';
import { ApiError } from '../../../data/http/api-client';
import { CRM_ERR_MESSAGES } from '../../../data/http/crm.errors';
import { NewPayment, OrderQuery, OrdersApi } from '../../../data/http/orders.api';
import { ORDER_ERR_MESSAGES, isOrderStale, orderErrorText } from '../../../data/http/orders.errors';
import { OrderCounts, needsDetail } from '../../../data/http/orders.mapper';
import {
  Order, OrderDraft, OrderStatusKey, Payment, addPayment, applyDraft, buildOrder, cancelOrder, isActive, isLate, orderPaid, orderTotal,
  removePaymentOf, reopenOrder, stageCounts, statusCounts, withStage,
} from '../../../domain/orders/order';

const HTTP = DATA_MODE === 'http';
/** detail GETs in flight at once while the list rows are filled with their lines/payments */
const HYDRATE_PARALLEL = 6;

export type OrderStatusCounts = Record<OrderStatusKey | 'all', number>;

/**
 * Orders. mock: the localStorage repository (the domain functions build the next state and `save` stores it).
 * http: the list is `GET /orders` (rows carry the server's totals but no lines/payments), the detail (lines, payments, the quote it came from) is read lazily
 * (`openDetail`, plus a background fill so the screens that sum lines keep working), and every change is a command (create/update/stage/cancel/reopen/payments/delete)
 * with `If-Match` whose answer (the full order) replaces the stored one. A 412/409 reloads the list.
 */
@Injectable({ providedIn: 'root' })
export class OrdersFacade extends EntityStore<Order> {
  private readonly api = HTTP ? inject(OrdersApi) : null;
  private readonly i18n = inject(I18n);
  private httpLoad?: Promise<void>;
  private hydrating?: Promise<void>;
  /** http: GET /orders/counts (tab counters, pipeline and KPIs stay right whatever is loaded) */
  readonly counts = signal<OrderCounts | null>(null);
  /** http: true once every row has its lines (background fill finished) */
  readonly detailed = signal(!HTTP);

  constructor() { super(inject(ORDERS)); this.i18n.add(CRM_ERR_MESSAGES); this.i18n.add(ORDER_ERR_MESSAGES); }

  readonly live = computed(() => this.items().filter((o) => o.status !== 'cancelled'));
  readonly active = computed(() => this.items().filter(isActive));
  readonly late = computed(() => this.items().filter((o) => isLate(o)));
  readonly revenue = computed(() => this.live().reduce((s, o) => s + orderTotal(o), 0));
  readonly collected = computed(() => this.live().reduce((s, o) => s + orderPaid(o), 0));
  /** tab counters: the server's (http) or derived from the list (mock) */
  readonly statusCounts = computed<OrderStatusCounts>(() => {
    const c = this.counts();
    return c ? { all: c.all, pending: c.pending, in_progress: c.in_progress, completed: c.completed, cancelled: c.cancelled, overdue: c.overdue } : statusCounts(this.items());
  });
  /** active orders per stage (the dashboard pipeline) */
  readonly stageCounts = computed<number[]>(() => this.counts()?.stages ?? stageCounts(this.items()));

  /** http: one read of the list + counts (idempotent like every store); `refresh()` re-reads on demand */
  override load(): Promise<void> {
    if (!this.api) return super.load();
    return (this.httpLoad ??= this.refresh().then(() => undefined, () => { this.loaded.set(true); this.httpLoad = undefined; }));
  }
  /** http: re-reads the list and counts; rows whose version did not change keep the lines/payments already fetched */
  override async refresh(): Promise<void> {
    const api = this.api;
    if (!api) return super.refresh();
    const [list] = await Promise.all([api.listAll(), this.refreshCounts().catch(() => undefined)]);
    const old = new Map(this.items().map((o) => [o.id, o]));
    this.setLocal(list.map((n) => { const o = old.get(n.id); return o && o.version === n.version && !needsDetail(o) ? { ...o, server: n.server } : n; }));
    void this.hydrate();
  }
  async refreshCounts(): Promise<void> { if (this.api) this.counts.set(await this.api.counts()); }

  /**
   * TODO(part 08 API): once `GET /orders?include=items,payments` exists (not in docs/modules/06-orders.md nor the endpoint code yet), replace this per-order N+1
   * (one detail GET per row) with a single list call using that include; `OrdersApi.listAll()` is the place, `hydrate` then goes away.
   */
  /** http: fills the rows with their lines/payments (a few parallel detail reads); a row changed meanwhile by a command is left alone */
  hydrate(): Promise<void> {
    const api = this.api;
    if (!api) return Promise.resolve();
    return (this.hydrating ??= (async () => {
      try {
        for (;;) {
          const todo = this.items().filter(needsDetail);
          if (!todo.length) break;
          let i = 0;
          await Promise.all(Array.from({ length: Math.min(HYDRATE_PARALLEL, todo.length) }, async () => {
            while (i < todo.length) {
              const row = todo[i++];
              try {
                const d = await api.detail(row.id);
                if (this.byId(row.id)?.version === row.version) this.upsertLocal(d);
              } catch (e) { if (ApiError.from(e).status === 404) this.removeLocal(row.id); else if (ApiError.from(e).status === 401) return; }
            }
          }));
          // rows still without lines failed (offline): do not spin
          if (this.items().filter(needsDetail).length >= todo.length) break;
        }
      } finally { this.hydrating = undefined; this.detailed.set(!this.items().some(needsDetail)); }
    })());
  }

  /** http: the full order (lines, payments, quote link, a fresh version) of one list row; no-op in mock */
  async openDetail(id: string): Promise<void> {
    if (!this.api) return;
    try { this.upsertLocal(await this.api.detail(id)); } catch (e) { await this.recover(e); throw e; }
  }

  /** the (ar/en) words of an API failure, for the toast */
  errorText(e: unknown): string { return orderErrorText(e, this.i18n); }

  async create(d: OrderDraft): Promise<Order> {
    const api = this.api;
    if (!api) { await this.load(); return super.save(buildOrder(d, this.items())); }
    let o: Order;
    try { o = await api.create(d); } catch (e) { await this.recover(e); throw e; }
    this.upsertLocal(o); await this.refreshCounts().catch(() => undefined);
    return o;
  }
  async update(o: Order, d: OrderDraft): Promise<Order> {
    const api = this.api;
    if (!api) return super.save(applyDraft(o, d));
    return this.command(() => api.update(o, d));
  }
  async setStage(o: Order, stage: number): Promise<Order> {
    const api = this.api;
    if (!api) return super.save(withStage(o, stage));
    return this.command(() => api.setStage(o, stage));
  }
  async cancel(o: Order): Promise<Order> {
    const api = this.api;
    if (!api) return super.save(cancelOrder(o));
    return this.command(() => api.cancel(o));
  }
  async reopen(o: Order): Promise<Order> {
    const api = this.api;
    if (!api) return super.save(reopenOrder(o));
    return this.command(() => api.reopen(o));
  }
  async addPayment(o: Order, p: NewPayment): Promise<Order> {
    const api = this.api;
    if (!api) return super.save(addPayment(o, p as Payment));
    return this.command(() => api.addPayment(o, p));
  }
  /** by the payment's server id (http) or identity (mock) */
  async removePayment(o: Order, p: Payment): Promise<Order> {
    const api = this.api;
    if (!api || !p.id) return super.save(removePaymentOf(o, p));
    const id = p.id;
    return this.command(() => api.removePayment(o, id));
  }

  /** http: only stage moves are routed (delivery/production/quality still move orders through the generic save); everything else is a command */
  override async save(e: Order): Promise<Order> {
    if (!this.api) return super.save(e);
    const cur = this.byId(e.id);
    if (cur && e.stage !== cur.stage) return this.setStage(cur, e.stage);
    throw new Error('orders are changed through the facade commands (create/update/setStage/cancel/reopen/addPayment/removePayment)');
  }
  /** http: DELETE (409 `Order.HasPayments` / `Order.InUse`); the quote it came from goes back to `contacted` on the server */
  override async remove(id: string): Promise<void> {
    const o = this.byId(id);
    if (!this.api || !o) return super.remove(id);
    try { await this.api.remove(o); } catch (e) { await this.recover(e); throw e; }
    this.removeLocal(id);
    await this.refreshCounts().catch(() => undefined);
  }

  /** server CSV of the orders that match the filters/sort (http); mock builds it on the page */
  exportCsv(f: OrderQuery): Promise<string> {
    if (!this.api) throw new Error('exportCsv is an http command');
    return this.api.exportCsv(f);
  }

  /** runs a write, stores the order it answers with and refreshes the counters; a stale/conflicting write re-reads the list */
  private async command(run: () => Promise<Order>): Promise<Order> {
    let o: Order;
    try { o = await run(); } catch (e) { await this.recover(e); throw e; }
    this.upsertLocal(o);
    await this.refreshCounts().catch(() => undefined);
    return o;
  }
  /** a 412/428 (stale version) or 409 (state changed elsewhere) means our rows are stale: re-read them */
  private async recover(e: unknown): Promise<void> {
    const a = ApiError.from(e);
    if (isOrderStale(e) || a.status === 409 || a.status === 404) await this.refresh().catch(() => undefined);
  }
}

