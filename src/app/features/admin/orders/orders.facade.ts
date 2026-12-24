import { Injectable, computed, inject, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { DATA_MODE } from '../../../data/data.config';
import { ORDERS } from '../../../data/ports/tokens';
import { EntityStore } from '../../../data/entity-store';
import { ApiError } from '../../../data/http/api-client';
import { DocumentsUnavailableError } from '../../../data/http/document.service';
import { Paged, ServerPager } from '../../../data/server-pager';
import { CustomersFacade } from '../customers/customers.facade';
import { CRM_ERR_MESSAGES } from '../../../data/http/crm.errors';
import { NewPayment, OrderQuery, OrdersApi } from '../../../data/http/orders.api';
import { ORDER_ERR_MESSAGES, isOrderStale, orderErrorText } from '../../../data/http/orders.errors';
import { OrderCounts } from '../../../data/http/orders.mapper';
import { OrderState } from '../../../data/http/operations.mapper';
import {
  Order, OrderDraft, OrderSort, OrderStatusKey, PaymentState, Payment, addPayment, applyDraft, buildOrder, cancelOrder, filterOrders, isActive, isLate, orderPaid, orderTotal,
  removePaymentOf, reopenOrder, sortOrders, stageCounts, statusCounts, withStage,
} from '../../../domain/orders/order';

const HTTP = DATA_MODE === 'http';

export type OrderStatusCounts = Record<OrderStatusKey | 'all', number>;
/** what the orders screen sends to the server (and what mock filters in memory): the tab, the payment filter, the search text and the sort */
export interface OrderPageQuery { status: OrderStatusKey | 'all'; pay: PaymentState | 'all'; q: string; sort: OrderSort; /** only the orders of this contract project (docs/modules/20-projects.md) */ projectId?: string }
const ZERO_COUNTS: OrderStatusCounts = { all: 0, pending: 0, in_progress: 0, completed: 0, cancelled: 0, overdue: 0 };

/**
 * Orders. mock: the localStorage repository (the domain functions build the next state and `save` stores it).
 * http: the screen's list is SERVER paged (`pager`: GET /orders with the tab/payment/search/sort as query params, rows without lines, `total` drives the paginator; counters are
 * GET /orders/counts); `items()` is only a cache of the orders seen (page rows, the active working set other screens load, opened details). `load()` fills the cache with ONE bounded
 * page of active orders (pickers, BOM, vouchers); the detail (lines, payments, notes, phone, quote, a fresh version) is read when an order opens or before an edit (`openDetail`),
 * and every change is a command (create/update/stage/cancel/reopen/payments/delete) with `If-Match` whose answer (the full order) replaces the cached one. A 412/409 refreshes.
 * mock: the localStorage repository holds everything; `pager` filters/sorts/slices it in memory with the same contract.
 */
@Injectable({ providedIn: 'root' })
export class OrdersFacade extends EntityStore<Order> {
  private readonly api = HTTP ? inject(OrdersApi) : null;
  private readonly i18n = inject(I18n);
  /** mock only (the in-memory name search); http rows carry the customer's name */
  private readonly customers = HTTP ? null : inject(CustomersFacade);
  private httpLoad?: Promise<void>;
  private workingSet = false;
  /** http: GET /orders/counts (tab counters, pipeline and KPIs stay right whatever is loaded) */
  readonly counts = signal<OrderCounts | null>(null);

  /** the orders screen's list: one server page at a time (http) / an in-memory slice (mock) */
  readonly pager = new ServerPager<Order, OrderPageQuery>(
    (q, page, size) => this.fetchPage(q, page, size),
    { status: 'all', pay: 'all', q: '', sort: 'newest' },
    { pageSize: 10, onRows: (rows) => { if (this.api) this.mergeLocal(rows); } },
  );

  constructor() { super(inject(ORDERS)); this.i18n.add(CRM_ERR_MESSAGES); this.i18n.add(ORDER_ERR_MESSAGES); }

  private async fetchPage(q: OrderPageQuery, page: number, size: number): Promise<Paged<Order>> {
    if (this.api) return this.api.list({ status: q.status, pay: q.pay, q: q.q, sort: q.sort, projectId: q.projectId }, page, size);
    await super.load();
    const name = (o: Order): string => o.customerName ?? this.customers?.byId(o.customerId)?.name ?? '';
    const all = sortOrders(filterOrders(this.items(), { status: q.status, pay: q.pay, q: q.q }, name), q.sort);
    return { items: all.slice((page - 1) * size, page * size), total: all.length };
  }
  /** the orders screen opens: first page + counters (idempotent; later changes go through `pager`) */
  async openList(): Promise<void> {
    if (!this.pager.loadedOnce()) await Promise.all([this.pager.reload(), this.refreshCounts().catch(() => undefined)]);
    this.loaded.set(true);
  }
  /** the rows of one page join the cache; a row whose version did not change keeps the detail-only fields already fetched (lines, payments, notes, phone, quote link) */
  private mergeLocal(rows: Order[]): void {
    const old = new Map(this._items().map((o) => [o.id, o]));
    const ids = new Set(rows.map((r) => r.id));
    const merged = rows.map((n) => {
      const o = old.get(n.id);
      return o && o.version === n.version ? { ...n, items: n.items.length ? n.items : o.items, payments: n.payments.length ? n.payments : o.payments, notes: o.notes, customerPhone: o.customerPhone, quote: o.quote } : n;
    });
    this.setLocal([...merged, ...this._items().filter((o) => !ids.has(o.id))]);
  }
  /** re-reads the current page after a write (no-op until the screen opened) */
  private pageChanged(): void { if (this.pager.loadedOnce()) void this.pager.reload(); }
  /** the newest orders of ONE customer (customer detail): http = GET /orders?customerId= (one page), mock = the stored orders */
  async forCustomer(customerId: string, limit = 50): Promise<Order[]> {
    if (this.api) return (await this.api.list({ customerId, sort: 'newest' }, 1, limit)).items;
    await super.load();
    return sortOrders(this.items().filter((o) => o.customerId === customerId), 'newest');
  }
  /** http: the cache gets the targeted order (GET /orders/{id}) for every id it does not hold yet (labels/lookups of vouchers, jobs, inspections); unknown/denied ids are skipped */
  async ensure(ids: Array<string | undefined>): Promise<void> {
    const api = this.api;
    if (!api) return;
    const missing = [...new Set(ids.filter((i): i is string => !!i && !this.byId(i)))].slice(0, 20);
    const got = await Promise.all(missing.map((id) => api.detail(id).catch(() => null)));
    const found = got.filter((o): o is Order => !!o);
    if (found.length) this.setLocal([...found, ...this._items().filter((o) => !found.some((f) => f.id === o.id))]);
  }

  readonly live = computed(() => this.items().filter((o) => o.status !== 'cancelled'));
  readonly active = computed(() => this.items().filter(isActive));
  readonly late = computed(() => this.items().filter((o) => isLate(o)));
  readonly revenue = computed(() => this.live().reduce((s, o) => s + orderTotal(o), 0));
  readonly collected = computed(() => this.live().reduce((s, o) => s + orderPaid(o), 0));
  /** tab counters: the server's (http) or derived from the list (mock) */
  readonly statusCounts = computed<OrderStatusCounts>(() => {
    const c = this.counts();
    return c ? { all: c.all, pending: c.pending, in_progress: c.in_progress, completed: c.completed, cancelled: c.cancelled, overdue: c.overdue } : this.api ? ZERO_COUNTS : statusCounts(this.items());
  });
  /** active orders per stage (the dashboard pipeline) */
  readonly stageCounts = computed<number[]>(() => this.counts()?.stages ?? stageCounts(this.items()));

  /** http: the working set (ONE bounded page of active orders with lines/payments) + counters, idempotent; the full list is never read. `refresh()` re-reads on demand */
  override load(): Promise<void> {
    if (!this.api) return super.load();
    return (this.httpLoad ??= Promise.all([this.loadWorking(), this.refreshCounts().catch(() => undefined)]).then(() => undefined, () => { this.loaded.set(true); this.httpLoad = undefined; }));
  }
  private async loadWorking(): Promise<void> {
    const api = this.api;
    if (!api) return;
    const r = await api.active();
    this.workingSet = true;
    // active orders that are no longer in the answer are not active any more: drop the stale copies (but never the rows the screen shows or the open detail)
    const keep = new Set(this.pager.rows().map((o) => o.id));
    const fresh = new Map(this.items().map((o) => [o.id, o]));
    const ids = new Set(r.items.map((o) => o.id));
    this.setLocal([
      ...r.items.map((n) => { const o = fresh.get(n.id); return o && o.version === n.version ? { ...n, notes: o.notes, customerPhone: o.customerPhone, quote: o.quote } : n; }),
      ...this.items().filter((o) => !ids.has(o.id) && (!isActive(o) || keep.has(o.id))),
    ]);
    this.loaded.set(true);
  }
  /** http: re-reads what is on screen (the CURRENT page, never the whole table), the working set when something loaded it, and the counters */
  override async refresh(): Promise<void> {
    if (!this.api) { await super.refresh(); await this.pager.reload().catch(() => undefined); return; }
    // the counters, and the rows on screen (the working set first so the page's rows win): independent requests
    const rows = (async () => {
      if (this.workingSet) await this.loadWorking();
      if (this.pager.loadedOnce()) await this.pager.reload();
    })();
    await Promise.all([this.refreshCounts().catch(() => undefined), rows]);
    this.loaded.set(true);
  }
  async refreshCounts(): Promise<void> { if (this.api) this.counts.set(await this.api.counts()); }

  /** http: the full order (lines, payments, quote link, a fresh version) of one list row; no-op in mock */
  async openDetail(id: string): Promise<void> {
    if (!this.api) return;
    try { this.upsertLocal(await this.api.detail(id)); } catch (e) { await this.recover(e); throw e; }
  }

  /**
   * http: another module moved the order (an inspection or a job status change): the server answers the order's new stage/status/version, apply it here
   * (no separate stage write) and re-read the counters.
   */
  applyState(s: OrderState): void {
    const o = this.byId(s.id);
    if (!o) { void this.refresh().catch(() => undefined); return; }
    this.upsertLocal({ ...o, stage: s.stage, status: s.status, version: s.version });
    void this.refreshCounts().catch(() => undefined);
    this.pageChanged();
  }

  /** the (ar/en) words of an API failure, for the toast */
  errorText(e: unknown): string { return orderErrorText(e, this.i18n); }

  async create(d: OrderDraft): Promise<Order> {
    const api = this.api;
    if (!api) { await this.load(); return this.mockSave(buildOrder(d, this.items())); }
    let o: Order;
    try { o = await api.create(d); } catch (e) { await this.recover(e); throw e; }
    this.upsertLocal(o); await this.refreshCounts().catch(() => undefined);
    this.pageChanged();
    return o;
  }
  async update(o: Order, d: OrderDraft): Promise<Order> {
    const api = this.api;
    if (!api) return this.mockSave(applyDraft(o, d));
    return this.command(() => api.update(o, d));
  }
  async setStage(o: Order, stage: number, notifyCustomer?: boolean): Promise<Order> {
    const api = this.api;
    if (!api) return this.mockSave(withStage(o, stage));
    return this.command(() => api.setStage(o, stage, notifyCustomer));
  }
  async cancel(o: Order): Promise<Order> {
    const api = this.api;
    if (!api) return this.mockSave(cancelOrder(o));
    return this.command(() => api.cancel(o));
  }
  async reopen(o: Order): Promise<Order> {
    const api = this.api;
    if (!api) return this.mockSave(reopenOrder(o));
    return this.command(() => api.reopen(o));
  }
  async addPayment(o: Order, p: NewPayment): Promise<Order> {
    const api = this.api;
    if (!api) return this.mockSave(addPayment(o, { ...p, receiptNo: this.nextNo('RCT', this.items().flatMap((x) => x.payments.map((y) => y.receiptNo))) } as Payment));
    return this.command(() => api.addPayment(o, p));
  }
  /**
   * Issue the invoice: fixes the official number (idempotent on the server). http: `POST /orders/{id}/invoice` with If-Match, then the order is read again (fresh version);
   * mock: a fake `INV-YYYY-NNNNN` stored with the order.
   */
  async issueInvoice(o: Order): Promise<Order> {
    const api = this.api;
    if (!api) {
      await this.load();
      return this.mockSave({ ...o, invoiceNo: this.nextNo('INV', this.items().map((x) => x.invoiceNo)), invoicedAt: new Date().toISOString() });
    }
    let r: { invoiceNo: string; invoicedAt: string; version: string | null };
    try { r = await api.issueInvoice(o); } catch (e) { await this.recover(e); throw e; }
    this.upsertLocal({ ...o, invoiceNo: r.invoiceNo, invoicedAt: r.invoicedAt, version: r.version ?? o.version });
    await this.openDetail(o.id).catch(() => undefined);
    this.pageChanged();
    return this.byId(o.id) ?? o;
  }
  /** mock numbering: `PREFIX-YYYY-NNNNN`, one more than the highest number of this year already stored */
  private nextNo(prefix: 'INV' | 'RCT', existing: Array<string | undefined>): string {
    const year = new Date().getFullYear();
    const re = new RegExp(`^${prefix}-${year}-([0-9]+)$`);
    const max = existing.reduce((m, n) => Math.max(m, Number(re.exec(n ?? '')?.[1] ?? 0)), 0);
    return `${prefix}-${year}-${String(max + 1).padStart(5, '0')}`;
  }

  /** http: the invoice (a proforma before it is issued) as a PDF in a new tab; the demo has no server */
  invoicePdf(o: Order): Promise<'opened' | 'downloaded'> {
    if (!this.api) throw new DocumentsUnavailableError();
    return this.api.invoicePdf(o, this.i18n.lang());
  }
  /** http: one payment's receipt PDF in a new tab */
  receiptPdf(o: Order, p: Payment): Promise<'opened' | 'downloaded'> {
    if (!this.api) throw new DocumentsUnavailableError();
    return this.api.receiptPdf(o, p, this.i18n.lang());
  }

  /** by the payment's server id (http) or identity (mock) */
  async removePayment(o: Order, p: Payment): Promise<Order> {
    const api = this.api;
    if (!api || !p.id) return this.mockSave(removePaymentOf(o, p));
    const id = p.id;
    return this.command(() => api.removePayment(o, id));
  }

  /** mock write: store it, then re-slice the page the screen shows */
  private async mockSave(o: Order): Promise<Order> { const r = await super.save(o); this.pageChanged(); return r; }

  /** http: only stage moves are routed (delivery/production/quality still move orders through the generic save); everything else is a command */
  override async save(e: Order): Promise<Order> {
    if (!this.api) return this.mockSave(e);
    const cur = this.byId(e.id);
    if (cur && e.stage !== cur.stage) return this.setStage(cur, e.stage);
    throw new Error('orders are changed through the facade commands (create/update/setStage/cancel/reopen/addPayment/removePayment)');
  }
  /** http: DELETE (409 `Order.HasPayments` / `Order.InUse`); the quote it came from goes back to `contacted` on the server */
  override async remove(id: string): Promise<void> {
    const o = this.byId(id);
    if (!this.api || !o) { await super.remove(id); this.pageChanged(); return; }
    try { await this.api.remove(o); } catch (e) { await this.recover(e); throw e; }
    this.removeLocal(id);
    await this.refreshCounts().catch(() => undefined);
    this.pageChanged();
  }

  /** server CSV of the orders that match the filters/sort (http); mock builds it on the page */
  exportCsv(f: OrderQuery): Promise<string> {
    if (!this.api) throw new Error('exportCsv is an http command');
    return this.api.exportCsv(f);
  }

  /** server Excel of the orders that match the filters/sort (http); resolves the saved file name */
  exportXlsx(f: OrderQuery): Promise<string> {
    if (!this.api) throw new DocumentsUnavailableError();
    return this.api.exportXlsx(f);
  }

  /** runs a write, stores the order it answers with and refreshes the counters; a stale/conflicting write re-reads the list */
  private async command(run: () => Promise<Order>): Promise<Order> {
    let o: Order;
    try { o = await run(); } catch (e) { await this.recover(e); throw e; }
    this.upsertLocal(o);
    await this.refreshCounts().catch(() => undefined);
    this.pageChanged();
    return o;
  }
  /** a 412/428 (stale version) or 409 (state changed elsewhere) means our rows are stale: re-read them */
  private async recover(e: unknown): Promise<void> {
    const a = ApiError.from(e);
    if (isOrderStale(e) || a.status === 409 || a.status === 404) await this.refresh().catch(() => undefined);
  }
}

