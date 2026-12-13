import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { I18n } from '../../../core/i18n/i18n.service';
import { ActivityFacade } from '../../../core/activity.facade';
import { provideAnalyticsStream } from '../../../data/analytics/analytics.providers';
import { DueRow } from '../../../data/http/insights.mapper';
import { Order, STAGES, orderNo } from '../../../domain/orders/order';
import { diffDays, today } from '../../../domain/shared/dates';
import { Empty, FDatePipe, KwdPipe, Pill, TPipe } from '../../../shared/ui';
import { ApexChart, ApexOptions, ChartTokens } from '../../../shared/ui/apex-chart';
import { ProductsFacade } from '../catalog/products.facade';
import { OrderLookup } from '../orders/order-ui';
import { MESSAGES } from './dashboard.i18n';
import { ANALYTICS_MESSAGES } from './analytics.i18n';
import { MATERIAL_UI } from '../../../shared/ui/material';
import { DoorViewer } from '../../../shared/three/door-viewer';
import { orderItemSpec } from '../shared/door-3d.helpers';
import { registerDoor3dI18n } from '../shared/door-3d.i18n';
import { DigestCard } from './digest-card';
import { MarginCard } from './margin-card';
import { AnalyticsLive } from './analytics-live';
import { WebAnalytics } from './web-analytics';
import { DashboardData } from './dashboard.data';

const COUNT_KEYS = ['pending', 'in_progress', 'completed', 'cancelled', 'overdue'] as const;
export type DashView = 'overview' | 'web';

@Component({
  selector: 'app-dashboard-page',
  imports: [TPipe, KwdPipe, FDatePipe, Pill, Empty, RouterLink, DoorViewer, ApexChart, WebAnalytics, DigestCard, MarginCard, ...MATERIAL_UI],
  // the live stream belongs to the page: opened on enter, closed on leave (header chip + analytics view share it)
  providers: [provideAnalyticsStream(), AnalyticsLive, DashboardData],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './dashboard.page.html',
  styleUrl: './dashboard.page.scss',
})
export default class DashboardPage {
  protected readonly i18n = inject(I18n);
  protected readonly data = inject(DashboardData);
  protected readonly products = inject(ProductsFacade);
  protected readonly activity = inject(ActivityFacade);
  protected readonly lookup = inject(OrderLookup);
  protected readonly live = inject(AnalyticsLive);
  private readonly router = inject(Router);

  /** `?view=web` (bound by withComponentInputBinding) */
  readonly view = input<string>();
  protected readonly tab = computed<DashView>(() => (this.view() === 'web' ? 'web' : 'overview'));

  protected readonly stages = STAGES;
  protected readonly countKeys = COUNT_KEYS;
  protected readonly dueCols = ['id', 'customer', 'due', 'stage', 'rem'];
  protected readonly lateCols = ['id', 'customer', 'due', 'late', 'rem'];
  protected readonly no = orderNo;

  protected readonly ready = this.data.loaded;
  protected readonly sales = this.data.sales;
  protected readonly collected = this.data.collected;
  protected readonly outstanding = this.data.outstanding;
  protected readonly collectedPct = this.data.collectedPct;
  /** http: GET /insights/dashboard; mock: derived from the list */
  protected readonly counts = this.data.counts;
  protected readonly pipeline = this.data.pipeline;
  protected readonly upcoming = this.data.upcoming;
  protected readonly overdue = this.data.overdue;
  protected readonly profit = this.data.profit;
  protected readonly bySales = this.data.bySales;
  protected readonly hasSales = computed(() => this.bySales().some((b) => b.value > 0));
  /** the active order with the nearest due date + its main door, shown in the (only) 3D viewer of this page */
  protected readonly next = computed(() => {
    const n = this.data.next();
    if (!n) return null;
    const { order, main } = n;
    return {
      order, main, spec: orderItemSpec(main.item, main.product), more: order.items.length - 1,
      late: order.dueDate < today(), name: this.i18n.pick(main.product.name, main.product.nameEn),
    };
  });
  protected readonly alerts = this.data.alerts;
  protected readonly recent = computed(() => [...this.activity.items()].sort((a, b) => b.at - a.at).slice(0, 8));

  // ───────── overview charts ─────────
  private readonly money = (v: number) => this.i18n.money(v);
  private readonly months = this.data.months;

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
    this.activity.load();
  }

  protected setTab(v: DashView): void {
    void this.router.navigate([], { queryParams: { view: v === 'web' ? 'web' : null }, queryParamsHandling: 'merge', replaceUrl: true });
  }

  protected daysLeft = (o: Pick<DueRow, 'dueDate'> | Order): number => diffDays(o.dueDate, today());
  protected actText(a: { text: string; textEn?: string }): string { return this.i18n.pick(a.text, a.textEn); }
}
