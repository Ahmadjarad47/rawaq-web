import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { DATA_MODE } from '../../../data/data.config';
import { InsightsApi } from '../../../data/http/insights.api';
import { DashboardCounts, DashboardInsights, DueRow, MonthPoint, StockAlertRow } from '../../../data/http/insights.mapper';
import { OrdersApi } from '../../../data/http/orders.api';
import { COST_PROFILES } from '../../../data/ports/tokens';
import { CostProfile, ProfitStats, profitStats } from '../../../domain/accounting/accounting';
import { DOOR_TYPES, DoorType } from '../../../domain/catalog/product';
import { Order, dueWithin, orderDue, orderNo, overdueOrders, salesBy } from '../../../domain/orders/order';
import { stockLevel } from '../../../domain/stock/stock';
import { diffDays, today } from '../../../domain/shared/dates';
import { ProductsFacade } from '../catalog/products.facade';
import { OrderLookup } from '../orders/order-ui';
import { OrdersFacade } from '../orders/orders.facade';
import { StockFacade } from '../stock/stock.facade';
import { MainItem, mainItem, nextDelivery } from '../shared/door-3d.helpers';
import { CustomersFacade } from '../customers/customers.facade';
import { monthlyRevenue } from './dashboard.charts';
import { DashboardRefresh } from './dashboard-refresh';

const HTTP = DATA_MODE === 'http';
/** the API caches the dashboard for 60 s and answers `304` while nothing changed, so re-asking this often costs next to nothing */
const POLL_MS = 60_000;

/**
 * What the overview shows, behind one shape.
 * http: ONE `GET /insights/dashboard` (status/stage counts, revenue, month, sales by type, profit, the due-soon / overdue top rows, low stock, the next order to deliver)
 * + `GET /insights/revenue/monthly`; the orders, stock and cost profiles are NOT loaded. The next order's lines come from its detail (`GET /orders/{id}`) for the 3D viewer.
 * mock: derived client-side from the local orders / stock / cost profiles, as before.
 */
@Injectable()
export class DashboardData {
  private readonly orders = inject(OrdersFacade);
  private readonly stock = inject(StockFacade);
  private readonly products = inject(ProductsFacade);
  private readonly customers = inject(CustomersFacade);
  private readonly lookup = inject(OrderLookup);
  private readonly insights = HTTP ? inject(InsightsApi) : null;
  private readonly ordersApi = HTTP ? inject(OrdersApi) : null;
  private readonly costRepo = inject(COST_PROFILES);

  private readonly remote = signal<DashboardInsights | null>(null);
  private readonly remoteMonths = signal<MonthPoint[]>([]);
  private readonly nextOrder = signal<Order | null>(null);
  private readonly costs = signal<CostProfile[]>([]);
  private readonly costsLoaded = signal(false);

  readonly loaded = computed(() => (HTTP ? this.remote() !== null : this.orders.loaded() && this.stock.loaded() && this.costsLoaded()) && this.products.loaded() && this.customers.loaded());
  /** http: the request failed (kept apart from "still loading") */
  readonly failed = signal(false);

  // ---- KPIs
  readonly sales = computed(() => this.remote()?.revenue.sales ?? this.orders.revenue());
  readonly collected = computed(() => this.remote()?.revenue.collected ?? this.orders.collected());
  readonly outstanding = computed(() => this.remote()?.revenue.outstanding ?? this.sales() - this.collected());
  readonly collectedPct = computed(() => this.remote()?.revenue.collectedPct ?? (this.sales() > 0 ? Math.round((this.collected() / this.sales()) * 100) : 0));
  readonly counts = computed<DashboardCounts>(() => this.remote()?.counts ?? this.orders.statusCounts());
  /** null over http: the store holds only the customers seen so far, so its size is not the number of customers */
  readonly customerCount = computed(() => (HTTP ? null : this.customers.count()));
  readonly ordersCount = computed(() => this.remote()?.counts.all ?? this.orders.count());
  /** active = pending + in progress + overdue (overdue is counted apart from its status) */
  readonly activeCount = computed(() => { const c = this.remote()?.counts; return c ? c.pending + c.in_progress + c.overdue : this.orders.active().length; });
  readonly pipeline = computed<number[]>(() => this.remote()?.stages ?? this.orders.stageCounts());
  readonly profit = computed<ProfitStats>(() => this.remote()?.profit ?? profitStats(this.orders.items(), this.costs()));

  // ---- charts
  readonly months = computed<MonthPoint[]>(() => (HTTP ? this.remoteMonths() : monthlyRevenue(this.orders.items(), today(), 12)));
  readonly bySales = computed(() => {
    const r = this.remote();
    if (r) return r.byType.map((b) => ({ type: b.type as DoorType, value: b.value, pct: b.pct }));
    const type = (id: string): DoorType | '' => this.products.byId(id)?.type ?? '';
    const m = salesBy(this.orders.items(), (i) => type(i.productId));
    const types = [...DOOR_TYPES];
    const total = types.reduce((s, t) => s + (m[t] ?? 0), 0);
    return types.map((t) => ({ type: t, value: m[t] ?? 0, pct: total ? Math.round(((m[t] ?? 0) / total) * 100) : 0 }));
  });

  // ---- tables
  readonly upcoming = computed<DueRow[]>(() => this.remote()?.dueSoon.top ?? dueWithin(this.orders.items(), 7).map((o) => this.row(o)));
  readonly overdue = computed<DueRow[]>(() => this.remote()?.overdue.top ?? overdueOrders(this.orders.items()).map((o) => this.row(o)));
  readonly upcomingCount = computed(() => this.remote()?.dueSoon.count ?? this.upcoming().length);
  readonly overdueCount = computed(() => this.remote()?.overdue.count ?? this.overdue().length);
  readonly alerts = computed<StockAlertRow[]>(() =>
    this.remote()?.lowStock.top ?? this.stock.alerts().slice(0, 6).map((k) => ({ id: k.id, name: k.name, qty: k.qty, min: k.min, unit: k.unit, level: stockLevel(k) })),
  );

  /** the active order closest to delivery + its main door (the dashboard's only 3D viewer) */
  readonly next = computed<{ order: Order; main: MainItem } | null>(() => {
    if (HTTP) {
      const o = this.nextOrder();
      const main = o && mainItem(o, (id) => this.products.byId(id));
      return o && main ? { order: o, main } : null;
    }
    return nextDelivery(this.orders.items(), today(), (id) => this.products.byId(id));
  });

  constructor() {
    this.products.load(); this.customers.load(); this.lookup.load().catch(() => undefined);
    if (!HTTP) {
      this.orders.load(); this.stock.load();
      this.costRepo.list().then((c) => { this.costs.set(c); this.costsLoaded.set(true); });
      return;
    }
    void this.refresh();
    inject(DestroyRef).onDestroy(inject(DashboardRefresh).register(() => this.refresh())); // live events re-read the reports while the page is open
    if (typeof window !== 'undefined') {
      // a hidden tab does not poll; it refreshes once when it becomes visible again
      const t = setInterval(() => { if (document.visibilityState === 'visible') void this.refresh(); }, POLL_MS);
      const onVisible = () => { if (document.visibilityState === 'visible') void this.refresh(); };
      document.addEventListener('visibilitychange', onVisible);
      inject(DestroyRef).onDestroy(() => { clearInterval(t); document.removeEventListener('visibilitychange', onVisible); });
    }
  }

  /** http: re-reads the reports (an unchanged one answers 304 and keeps its body); no-op in mock (the facades are live signals) */
  async refresh(): Promise<void> {
    const api = this.insights;
    if (!api) return;
    try {
      const [d, m] = await Promise.all([api.dashboard(), api.monthly(12)]);
      this.failed.set(false);
      this.remote.set(d); this.remoteMonths.set(m);
      await this.loadNext(d.nextDue?.orderId);
    } catch {
      this.failed.set(true);
      if (!this.remote()) this.remote.set(EMPTY);
    }
  }

  private async loadNext(id: string | undefined): Promise<void> {
    if (!id) { this.nextOrder.set(null); return; }
    if (this.nextOrder()?.id === id) return;
    try { this.nextOrder.set(await this.ordersApi!.detail(id)); } catch { this.nextOrder.set(null); }
  }

  private row(o: Order): DueRow {
    return { id: o.id, no: orderNo(o), customerName: this.lookup.orderCustomer(o), dueDate: o.dueDate, lateDays: Math.max(0, diffDays(today(), o.dueDate)), due: orderDue(o), stage: o.stage };
  }
}

const EMPTY: DashboardInsights = {
  counts: { all: 0, pending: 0, in_progress: 0, completed: 0, cancelled: 0, overdue: 0 }, stages: [0, 0, 0, 0, 0, 0],
  revenue: { sales: 0, collected: 0, outstanding: 0, collectedPct: 0 }, month: { sales: 0, collected: 0 }, byType: [],
  profit: { revenue: 0, cost: 0, profit: 0, marginPct: 0, ordersCosted: 0, ordersMissingCost: 0 },
  overdue: { count: 0, top: [] }, dueSoon: { count: 0, top: [] }, lowStock: { count: 0, out: 0, top: [] }, nextDue: null,
};
