import { ChangeDetectionStrategy, Component, computed, inject, untracked } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import {
  BUCKET_MS, DEVICES, FUNNEL, Hit, LIVE_BUCKETS, PAGES, REGIONS, SOURCES, funnelRates, topEntries,
} from '../../../domain/analytics/analytics';
import { ApexChart, ApexOptions, ChartTokens } from '../../../shared/ui/apex-chart';
import { Icon } from '../../../shared/ui/icon';
import { TPipe } from '../../../shared/pipes/t.pipe';
import { AnalyticsLive } from './analytics-live';
import { mmss } from './dashboard.charts';

const DEVICE_ICON: Record<string, string> = { mobile: 'phone', desktop: 'monitor', tablet: 'tablet' };

@Component({
  selector: 'app-web-analytics',
  imports: [ApexChart, TPipe, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './web-analytics.html',
  styleUrl: './web-analytics.scss',
})
export class WebAnalytics {
  protected readonly live = inject(AnalyticsLive);
  protected readonly i18n = inject(I18n);
  protected readonly s = this.live.state;
  protected readonly mmss = mmss;
  protected readonly deviceIcon = DEVICE_ICON;

  private readonly t = (k: string) => this.i18n.t(k);
  private readonly n = (v: number) => this.i18n.number(v);

  protected readonly pagesPerSession = computed(() => { const s = this.s(); return s?.sessions ? this.i18n.number(s.views / s.sessions, 1) : '0'; });
  protected readonly funnel = computed(() => { const s = this.s(); return s ? funnelRates(s.funnel) : []; });

  // ───────── sparkline (active users) ─────────
  protected readonly sparkOpts = (t: ChartTokens): ApexOptions => ({
    chart: { type: 'area', sparkline: { enabled: true }, animations: { dynamicAnimation: { speed: 900 } } },
    colors: [t.card], stroke: { width: 2 },
    fill: { type: 'gradient', gradient: { shadeIntensity: 0, opacityFrom: 0.35, opacityTo: 0, stops: [0, 100] } },
    tooltip: { enabled: false },
  });
  protected readonly sparkSeries = computed(() => [{ name: 'active', data: this.s()?.activeHistory ?? [] }]);

  // ───────── realtime area ─────────
  protected readonly realtimeOpts = computed(() => {
    const name = this.t('an.views');
    return (t: ChartTokens): ApexOptions => ({
      chart: { type: 'area', animations: { dynamicAnimation: { speed: 900 } } },
      colors: [t.ink],
      stroke: { width: 2, curve: 'monotoneCubic' },
      fill: { type: 'gradient', gradient: { shadeIntensity: 0, opacityFrom: 0.28, opacityTo: 0.02, stops: [0, 95] } },
      xaxis: { type: 'datetime', range: (LIVE_BUCKETS - 1) * BUCKET_MS, labels: { datetimeUTC: false, format: 'HH:mm' }, tooltip: { enabled: false } },
      yaxis: { min: 0, forceNiceScale: true, labels: { formatter: (v: number) => this.n(Math.round(v)) } },
      tooltip: { x: { format: 'HH:mm:ss' }, y: { formatter: (v: number) => `${this.n(v)} ${name}` } },
      markers: { size: 0, hover: { size: 4 } },
    });
  });
  protected readonly realtimeSeries = computed(() => [{ name: this.t('an.views'), data: (this.s()?.live ?? []).map((p) => [p.t, p.v] as [number, number]) }]);

  // ───────── hourly columns ─────────
  protected readonly hourlyOpts = computed(() => {
    this.i18n.lang();
    return (t: ChartTokens): ApexOptions => ({
      chart: { type: 'bar', stacked: false },
      colors: [t.ink, t.ramp[3]],
      plotOptions: { bar: { columnWidth: '62%', borderRadius: 3, borderRadiusApplication: 'end' } },
      xaxis: { categories: Array.from({ length: 24 }, (_, h) => String(h).padStart(2, '0')), tickAmount: 12, labels: { rotate: 0, hideOverlappingLabels: true } },
      yaxis: { labels: { formatter: (v: number) => this.n(Math.round(v)) } },
      legend: { position: 'top', horizontalAlign: 'right' },
      tooltip: { shared: true, intersect: false, x: { formatter: (_: number, o?: { dataPointIndex: number }) => `${String(o?.dataPointIndex ?? 0).padStart(2, '0')}:00` } },
    });
  });
  protected readonly hourlySeries = computed(() => {
    const s = this.s();
    return [{ name: this.t('an.views'), data: s?.hourlyViews ?? [] }, { name: this.t('an.sessions'), data: s?.hourlySessions ?? [] }];
  });

  // ───────── sources donut ─────────
  protected readonly sourcesOpts = computed(() => {
    const labels = SOURCES.map((k) => this.t('an.src.' + k));
    return (t: ChartTokens): ApexOptions => ({
      chart: { type: 'donut' }, labels,
      colors: t.ramp,
      stroke: { width: 2, colors: [t.card] },
      legend: { position: 'bottom' },
      plotOptions: { pie: { donut: { size: '68%', labels: { show: true, name: { color: t.mut }, value: { color: t.ink, fontWeight: 700, formatter: (v: string) => this.n(Number(v)) }, total: { show: true, label: this.t('an.sessions'), color: t.mut, formatter: (w: { globals: { seriesTotals: number[] } }) => this.n(w.globals.seriesTotals.reduce((a, b) => a + b, 0)) } } } } },
      tooltip: { y: { formatter: (v: number) => this.n(v) } },
    });
  });
  protected readonly sourcesSeries = computed(() => { const s = this.s(); return s ? SOURCES.map((k) => s.sources[k]) : []; });

  // ───────── devices radial ─────────
  protected readonly devicesOpts = computed(() => {
    const labels = DEVICES.map((k) => this.t('an.dev.' + k));
    return (t: ChartTokens): ApexOptions => ({
      chart: { type: 'radialBar' }, labels,
      colors: [t.ink, t.ramp[2], t.ramp[4]],
      plotOptions: { radialBar: { hollow: { size: '34%' }, track: { background: t.line, strokeWidth: '100%' }, dataLabels: { name: { fontSize: '13px', color: t.mut }, value: { fontSize: '20px', fontWeight: 700, color: t.ink, formatter: (v: number) => `${Math.round(v)}%` }, total: { show: true, label: labels[0], color: t.mut, formatter: (w: { globals: { series: number[] } }) => `${Math.round(w.globals.series[0])}%` } } } },
      stroke: { lineCap: 'round' },
      legend: { show: true, position: 'bottom' },
    });
  });
  protected readonly devicesSeries = computed(() => {
    const s = this.s();
    if (!s) return [];
    const total = DEVICES.reduce((a, k) => a + s.devices[k], 0) || 1;
    return DEVICES.map((k) => Math.round((s.devices[k] / total) * 1000) / 10);
  });

  // ───────── top pages (horizontal bars) ─────────
  private readonly pageOrder = computed(() => { const s = this.s(); return s ? topEntries(s.pages, PAGES.length) : []; });
  /** a string, so the options only rebuild when the ranking (or language) really changes, not on every count */
  private readonly pageCats = computed(() => this.pageOrder().map((e) => this.t('an.page.' + e.key)).join('|'));
  protected readonly pagesOpts = computed(() => {
    const cats = this.pageCats();
    return (t: ChartTokens): ApexOptions => ({
      chart: { type: 'bar' },
      colors: [t.ink],
      plotOptions: { bar: { horizontal: true, barHeight: '62%', borderRadius: 4, borderRadiusApplication: 'end', dataLabels: { position: 'center' } } },
      dataLabels: { enabled: true, style: { colors: [t.card], fontWeight: 600 }, formatter: (v: number) => this.n(v) },
      xaxis: { categories: cats.split('|'), labels: { formatter: (v: string) => this.n(Number(v)) } },
      grid: { xaxis: { lines: { show: true } }, yaxis: { lines: { show: false } } },
      tooltip: { y: { formatter: (v: number) => this.n(v) } },
    });
  });
  protected readonly pagesSeries = computed(() => [{ name: this.t('an.views'), data: this.pageOrder().map((e) => e.n) }]);

  // ───────── regions treemap ─────────
  protected readonly regionsOpts = (t: ChartTokens): ApexOptions => ({
    chart: { type: 'treemap' },
    colors: t.ramp,
    plotOptions: { treemap: { distributed: true, enableShades: false, borderRadius: 6 } },
    dataLabels: { enabled: true, style: { fontSize: '13px', fontWeight: 600 }, formatter: ((text: string, o: { value: number }) => [text, this.n(o.value)]) as unknown as (v: string | number | number[]) => string },
    legend: { show: false },
    stroke: { width: 3, colors: [t.card] },
    tooltip: { y: { formatter: (v: number) => this.n(v) } },
  });
  protected readonly regionsSeries = computed(() => {
    const s = this.s();
    return [{ data: s ? REGIONS.filter((k) => k !== 'unknown' || s.regions[k] > 0).map((k) => ({ x: this.t('an.reg.' + k), y: s.regions[k] })).sort((a, b) => b.y - a.y) : [] }];
  });

  // ───────── funnel ─────────
  protected readonly funnelOpts = computed(() => {
    const cats = FUNNEL.map((k) => this.t('an.step.' + k));
    const pct = (i: number) => untracked(this.funnel)[i]?.pct ?? 0; // read at label time: counts change every second, the options don't
    return (t: ChartTokens): ApexOptions => ({
      chart: { type: 'bar' },
      colors: t.ramp.slice(0, 5),
      plotOptions: { bar: { horizontal: true, isFunnel: true, distributed: true, barHeight: '84%', borderRadius: 0 } },
      dataLabels: { enabled: true, style: { colors: [t.card, t.card, t.ink, t.ink, t.ink], fontWeight: 600 }, dropShadow: { enabled: false }, formatter: (v: number, o: { dataPointIndex: number }) => `${cats[o.dataPointIndex]} · ${this.n(v)} (${pct(o.dataPointIndex)}%)` },
      xaxis: { categories: cats },
      legend: { show: false },
      grid: { show: false },
      tooltip: { y: { formatter: (v: number) => this.n(v) } },
    });
  });
  protected readonly funnelSeries = computed(() => [{ name: this.t('an.views'), data: this.funnel().map((f) => f.n) }]);

  // ───────── feed ─────────
  protected ago(h: Hit): string {
    const now = this.s()?.at ?? Date.now();
    const sec = Math.max(0, Math.round((now - h.at) / 1000));
    if (sec < 3) return this.t('an.ago.now');
    return sec < 60 ? this.i18n.t('an.ago.s', { n: sec }) : this.i18n.t('an.ago.m', { n: Math.floor(sec / 60) });
  }
}
