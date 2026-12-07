import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { I18n } from '../../../core/i18n/i18n.service';
import { ActivityFacade } from '../../../core/activity.facade';
import { COST_PROFILES } from '../../../data/ports/tokens';
import { provideAnalyticsStream } from '../../../data/analytics/analytics.providers';
import { CostProfile, profitStats } from '../../../domain/accounting/accounting';
import { DOOR_TYPES, DoorType } from '../../../domain/catalog/product';
import { Order, STAGES, dueWithin, orderDue, orderNo, overdueOrders, salesBy } from '../../../domain/orders/order';
import { stockLevel } from '../../../domain/stock/stock';
import { diffDays, today } from '../../../domain/shared/dates';
import { Empty, FDatePipe, KwdPipe, Pill, TPipe } from '../../../shared/ui';
import { ApexChart, ApexOptions, ChartTokens } from '../../../shared/ui/apex-chart';
import { CustomersFacade } from '../customers/customers.facade';
import { ProductsFacade } from '../catalog/products.facade';
import { StockFacade } from '../stock/stock.facade';
import { OrdersFacade } from '../orders/orders.facade';
import { OrderLookup } from '../orders/order-ui';
import { MESSAGES } from './dashboard.i18n';
import { ANALYTICS_MESSAGES } from './analytics.i18n';
import { MATERIAL_UI } from '../../../shared/ui/material';
import { DoorViewer } from '../../../shared/three/door-viewer';
import { nextDelivery, orderItemSpec } from '../shared/door-3d.helpers';
import { registerDoor3dI18n } from '../shared/door-3d.i18n';
import { AnalyticsLive } from './analytics-live';
import { WebAnalytics } from './web-analytics';
import { monthlyRevenue } from './dashboard.charts';

const COUNT_KEYS = ['pending', 'in_progress', 'completed', 'cancelled', 'overdue'] as const;
export type DashView = 'overview' | 'web';

@Component({
  selector: 'app-dashboard-page',
  imports: [TPipe, KwdPipe, FDatePipe, Pill, Empty, RouterLink, DoorViewer, ApexChart, WebAnalytics, ...MATERIAL_UI],
  // the live stream belongs to the page: opened on enter, closed on leave (header chip + analytics view share it)
  providers: [provideAnalyticsStream(), AnalyticsLive],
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
  protected readonly live = inject(AnalyticsLive);
  private readonly router = inject(Router);
  private readonly costRepo = inject(COST_PROFILES);
  private readonly costs = signal<CostProfile[]>([]);
  private readonly costsLoaded = signal(false);

  /** `?view=web` (bound by withComponentInputBinding) */
  readonly view = input<string>();
  protected readonly tab = computed<DashView>(() => (this.view() === 'web' ? 'web' : 'overview'));

  protected readonly stages = STAGES;
  protected readonly countKeys = COUNT_KEYS;
  protected readonly dueCols = ['id', 'customer', 'due', 'stage', 'rem'];
  protected readonly lateCols = ['id', 'customer', 'due', 'late', 'rem'];
  protected readonly stockLevel = stockLevel;
  protected readonly due = orderDue;
  protected readonly no = orderNo;

  protected readonly ready = computed(() => this.orders.loaded() && this.customers.loaded() && this.products.loaded() && this.stock.loaded() && this.costsLoaded());
  protected readonly sales = this.orders.revenue;
  protected readonly collected = this.orders.collected;
  protected readonly outstanding = computed(() => this.sales() - this.collected());
  protected readonly collectedPct = computed(() => (this.sales() > 0 ? Math.round((this.collected() / this.sales()) * 100) : 0));
  /** http: GET /orders/counts (right whatever is loaded); mock: derived from the list */
  protected readonly counts = this.orders.statusCounts;
  protected readonly pipeline = this.orders.stageCounts;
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

  // ───────── overview charts ─────────
  private readonly money = (v: number) => this.i18n.money(v);
  private readonly months = computed(() => monthlyRevenue(this.orders.items(), today(), 12));

  protected readonly monthlyOpts = computed(() => {
    const cats = this.months().map((m) => this.i18n.date(`${m.month}-01`, { month: 'short' }) + (m.month.endsWith('-01') ? ` ${m.month.slice(2, 4)}` : ''));
    return (t: ChartTokens): ApexOptions => ({
      chart: { type: 'area' },
      colors: [t.ink, t.ok],
      stroke: { width: [2.5, 2], curve: 'smooth', dashArray: [0, 5] },
      fill: { type: 'gradient', gradient: { shadeIntensity: 0, opacityFrom: 0.25, opacityTo: 0, stops: [0, 95] } },
      xaxis: { categories: cats, labels: { rotate: 0, hideOverlappingLabels: true } },
      yaxis: { labels: { formatter: (v: number) => this.i18n.number(v) } },
      legend: { position: 'top', horizontalAlign: 'right' },
      tooltip: { shared: true, y: { formatter: this.money } },
      markers: { size: 0, hover: { size: 5 } },
    });
  });
  protected readonly monthlySeries = computed(() => [
    { name: this.i18n.t('dash.chart.sales'), data: this.months().map((m) => m.sales) },
    { name: this.i18n.t('dash.chart.collected'), data: this.months().map((m) => m.collected) },
  ]);

  protected readonly collectionOpts = computed(() => {
    const label = this.i18n.t('dash.chart.collection');
    return (t: ChartTokens): ApexOptions => ({
      chart: { type: 'radialBar', sparkline: { enabled: true } },
      colors: [t.ink], labels: [label],
      plotOptions: { radialBar: { startAngle: -120, endAngle: 120, hollow: { size: '62%' }, track: { background: t.line, strokeWidth: '100%' }, dataLabels: { name: { offsetY: 22, color: t.mut, fontSize: '12px' }, value: { offsetY: -12, color: t.ink, fontSize: '26px', fontWeight: 700, formatter: (v: number) => `${Math.round(v)}%` } } } },
      stroke: { lineCap: 'round' },
    });
  });
  protected readonly collectionSeries = computed(() => [this.collectedPct()]);

  protected readonly typeOpts = computed(() => {
    const labels = this.bySales().map((b) => this.i18n.t('type.' + b.type));
    return (t: ChartTokens): ApexOptions => ({
      chart: { type: 'donut' }, labels, colors: t.ramp,
      stroke: { width: 2, colors: [t.card] },
      legend: { position: 'bottom' },
      plotOptions: { pie: { donut: { size: '66%', labels: { show: true, name: { color: t.mut }, value: { color: t.ink, fontWeight: 700, formatter: (v: string) => this.money(Number(v)) }, total: { show: true, label: this.i18n.t('dash.chart.sales'), color: t.mut, formatter: () => this.money(this.sales()) } } } } },
      tooltip: { y: { formatter: this.money } },
    });
  });
  protected readonly typeSeries = computed(() => this.bySales().map((b) => b.value));

  protected readonly pipelineOpts = computed(() => {
    // a process reads in the language's direction: first stage on the right in Arabic
    const cats = this.rtlOrder(STAGES.map((s) => this.i18n.t('stage.' + s)));
    const unit = this.i18n.t('dash.chart.orders');
    return (t: ChartTokens): ApexOptions => ({
      chart: { type: 'bar', events: { dataPointSelection: () => void this.router.navigate(['/admin/orders'], { queryParams: { view: 'board' } }) } },
      colors: t.ramp.slice(0, STAGES.length),
      plotOptions: { bar: { distributed: true, columnWidth: '58%', borderRadius: 6, borderRadiusApplication: 'end', dataLabels: { position: 'top' } } },
      dataLabels: { enabled: true, offsetY: -20, style: { colors: [t.ink], fontWeight: 700 } },
      xaxis: { categories: cats, labels: { rotate: 0, trim: true, hideOverlappingLabels: false } },
      yaxis: { show: false },
      grid: { show: false },
      legend: { show: false },
      tooltip: { y: { formatter: (v: number) => `${this.i18n.number(v)} ${unit}` } },
    });
  });
  protected readonly pipelineSeries = computed(() => [{ name: this.i18n.t('dashboard.pipeline.title'), data: this.rtlOrder(this.pipeline()) }]);

  private rtlOrder<T>(a: readonly T[]): T[] { return this.i18n.dir() === 'rtl' ? [...a].reverse() : [...a]; }

  constructor() {
    this.i18n.add(MESSAGES);
    this.i18n.add(ANALYTICS_MESSAGES);
    registerDoor3dI18n();
    this.orders.load(); this.customers.load(); this.products.load(); this.stock.load(); this.activity.load(); this.lookup.load();
    this.costRepo.list().then((c) => { this.costs.set(c); this.costsLoaded.set(true); });
  }

  protected setTab(v: DashView): void {
    void this.router.navigate([], { queryParams: { view: v === 'web' ? 'web' : null }, queryParamsHandling: 'merge', replaceUrl: true });
  }

  protected lateDays = (o: Order): number => Math.max(0, diffDays(today(), o.dueDate));
  protected daysLeft = (o: Order): number => diffDays(o.dueDate, today());
  protected actText(a: { text: string; textEn?: string }): string { return this.i18n.pick(a.text, a.textEn); }
}
