import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { I18n } from '../../../core/i18n/i18n.service';
import { ActivityFacade } from '../../../core/activity.facade';
import { COST_PROFILES } from '../../../data/ports/tokens';
import { CostProfile, profitStats } from '../../../domain/accounting/accounting';
import { DOOR_TYPES, DoorType } from '../../../domain/catalog/product';
import { Order, STAGES, dueWithin, orderDue, overdueOrders, salesBy, stageCounts, statusCounts } from '../../../domain/orders/order';
import { stockLevel } from '../../../domain/stock/stock';
import { diffDays, today } from '../../../domain/shared/dates';
import { Empty, FDatePipe, KwdPipe, PageHead, Pill, TPipe } from '../../../shared/ui';
import { CustomersFacade } from '../customers/customers.facade';
import { ProductsFacade } from '../catalog/products.facade';
import { StockFacade } from '../stock/stock.facade';
import { OrdersFacade } from '../orders/orders.facade';
import { OrderLookup } from '../orders/order-ui';
import { MESSAGES } from './dashboard.i18n';
import { MATERIAL_UI } from '../../../shared/ui/material';
import { DoorViewer } from '../../../shared/three/door-viewer';
import { nextDelivery, orderItemSpec } from '../shared/door-3d.helpers';
import { registerDoor3dI18n } from '../shared/door-3d.i18n';

const COUNT_KEYS = ['pending', 'in_progress', 'completed', 'cancelled', 'overdue'] as const;

@Component({
  selector: 'app-dashboard-page',
  imports: [PageHead, TPipe, KwdPipe, FDatePipe, Pill, Empty, RouterLink, DoorViewer, ...MATERIAL_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './dashboard.page.html',
  styleUrl: './dashboard.page.scss',
})
export default class DashboardPage {
  protected readonly i18n = inject(I18n);
  protected readonly orders = inject(OrdersFacade);
  protected readonly customers = inject(CustomersFacade);
  protected readonly products = inject(ProductsFacade);
  protected readonly stock = inject(StockFacade);
  protected readonly activity = inject(ActivityFacade);
  protected readonly lookup = inject(OrderLookup);
  private readonly costRepo = inject(COST_PROFILES);
  private readonly costs = signal<CostProfile[]>([]);
  private readonly costsLoaded = signal(false);

  protected readonly stages = STAGES;
  protected readonly countKeys = COUNT_KEYS;
  protected readonly dueCols = ['id', 'customer', 'due', 'stage', 'rem'];
  protected readonly lateCols = ['id', 'customer', 'due', 'late', 'rem'];
  protected readonly stockLevel = stockLevel;
  protected readonly due = orderDue;

  protected readonly ready = computed(() => this.orders.loaded() && this.customers.loaded() && this.products.loaded() && this.stock.loaded() && this.costsLoaded());
  protected readonly sales = this.orders.revenue;
  protected readonly collected = this.orders.collected;
  protected readonly outstanding = computed(() => this.sales() - this.collected());
  protected readonly collectedPct = computed(() => (this.sales() > 0 ? Math.round((this.collected() / this.sales()) * 100) : 0));
  protected readonly counts = computed(() => statusCounts(this.orders.items()));
  protected readonly pipeline = computed(() => stageCounts(this.orders.items()));
  protected readonly upcoming = computed(() => dueWithin(this.orders.items(), 7));
  protected readonly overdue = computed(() => overdueOrders(this.orders.items()));
  protected readonly profit = computed(() => profitStats(this.orders.items(), this.costs()));
  protected readonly bySales = computed(() => {
    const type = (id: string): DoorType | '' => this.products.byId(id)?.type ?? '';
    const m = salesBy(this.orders.items(), (i) => type(i.productId));
    const types = [...DOOR_TYPES];
    const total = types.reduce((s, t) => s + (m[t] ?? 0), 0);
    return types.map((t) => ({ type: t, value: m[t] ?? 0, pct: total ? Math.round(((m[t] ?? 0) / total) * 100) : 0 }));
  });
  protected readonly hasSales = computed(() => this.bySales().some((b) => b.value > 0));
  /** the active order with the nearest due date + its main door, shown in the (only) 3D viewer of this page */
  protected readonly next = computed(() => {
    const n = nextDelivery(this.orders.items(), today(), (id) => this.products.byId(id));
    if (!n) return null;
    const { order, main } = n;
    return {
      order, main, spec: orderItemSpec(main.item, main.product), more: order.items.length - 1,
      late: order.dueDate < today(), name: this.i18n.pick(main.product.name, main.product.nameEn),
    };
  });
  protected readonly alerts = computed(() => this.stock.alerts().slice(0, 6));
  protected readonly recent = computed(() => [...this.activity.items()].sort((a, b) => b.at - a.at).slice(0, 8));

  constructor() {
    inject(I18n).add(MESSAGES);
    registerDoor3dI18n();
    this.orders.load(); this.customers.load(); this.products.load(); this.stock.load(); this.activity.load(); this.lookup.load();
    this.costRepo.list().then((c) => { this.costs.set(c); this.costsLoaded.set(true); });
  }

  protected lateDays = (o: Order): number => Math.max(0, diffDays(today(), o.dueDate));
  protected daysLeft = (o: Order): number => diffDays(o.dueDate, today());
  protected actText(a: { text: string; textEn?: string }): string { return this.i18n.pick(a.text, a.textEn); }
}
