import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { QuotesApi } from '../../../data/http/quotes.api';
import { ApiError } from '../../../data/http/api-client';
import { WinLoss, defaultWinLossRange, winLossRangeOk } from '../../../domain/quotes/followup';
import { today as todayIso } from '../../../domain/shared/dates';
import { ApexChart, ApexOptions, ChartTokens } from '../../../shared/ui/apex-chart';
import { Alert, Empty, KwdPipe, MATERIAL_UI, TPipe } from '../../../shared/ui';
import { FOLLOWUP_MESSAGES } from './quotes.followup.i18n';

const isoDay = (d: Date | null): string => (d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : '');
const toDate = (iso: string): Date | null => (iso ? new Date(iso + 'T00:00:00') : null);

/**
 * The «win / loss» tab of the quotes page (part 22, R14): cards (win rate, converted value, lost value, average days to convert), a donut of the loss reasons, bars by creation month and a
 * table by source, for the quotes created in a date range (the last six months by default). Reads `GET /insights/quotes/win-loss`.
 */
@Component({
  selector: 'app-quote-winloss',
  imports: [Alert, ApexChart, Empty, KwdPipe, TPipe, ...MATERIAL_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .range { display: flex; flex-wrap: wrap; gap: .75rem; align-items: center; }
    .grid { display: grid; gap: 1rem; grid-template-columns: repeat(auto-fit, minmax(min(22rem, 100%), 1fr)); }
    h2 { margin: 0 0 .5rem; font-size: 1.05rem; }
    .kpi small, .kpi span { display: block; }
  `,
  template: `
    <div class="stack">
      <div class="range">
        <mat-form-field subscriptSizing="dynamic">
          <mat-label>{{ 'wl.from' | t }}</mat-label>
          <input matInput [matDatepicker]="dpFrom" [value]="fromDate()" (dateChange)="from.set(iso($event.value))" />
          <mat-datepicker-toggle matIconSuffix [for]="dpFrom" />
          <mat-datepicker #dpFrom />
        </mat-form-field>
        <mat-form-field subscriptSizing="dynamic">
          <mat-label>{{ 'wl.to' | t }}</mat-label>
          <input matInput [matDatepicker]="dpTo" [value]="toDateValue()" (dateChange)="to.set(iso($event.value))" />
          <mat-datepicker-toggle matIconSuffix [for]="dpTo" />
          <mat-datepicker #dpTo />
        </mat-form-field>
        <button matButton="outlined" type="button" [disabled]="loading() || !rangeOk()" (click)="load()">{{ 'wl.apply' | t }}</button>
        <small class="muted">{{ 'wl.range' | t }}</small>
      </div>

      @if (error()) { <app-alert kind="bad">{{ error() }}</app-alert> }
      @if (loading()) { <mat-progress-bar mode="indeterminate" [attr.aria-label]="'wl.loading' | t" /> }

      @if (report(); as r) {
        @if (r.totals.created === 0) {
          <app-empty icon="orders" [title]="'wl.empty' | t" [text]="''" />
        } @else {
          <div class="kpis four">
            <mat-card appearance="outlined" class="kpi main"><small>{{ 'wl.kpi.rate' | t }}</small><strong>{{ i18n.number(r.totals.winRatePct, 1) }}%</strong><span>{{ 'wl.kpi.rateSub' | t: { c: r.totals.converted, n: r.totals.converted + r.totals.lost } }}</span></mat-card>
            <mat-card appearance="outlined" class="kpi"><small>{{ 'wl.kpi.won' | t }}</small><strong>{{ r.totals.convertedValue | kwd }}</strong><span>{{ r.totals.converted }}</span></mat-card>
            <mat-card appearance="outlined" class="kpi"><small>{{ 'wl.kpi.lost' | t }}</small><strong>{{ r.totals.lostValue | kwd }}</strong><span>{{ r.totals.lost }}</span></mat-card>
            <mat-card appearance="outlined" class="kpi"><small>{{ 'wl.kpi.days' | t }}</small><strong>{{ i18n.number(r.totals.avgDaysToConvert, 1) }}</strong><span>{{ 'wl.kpi.daysSub' | t }}</span></mat-card>
          </div>
          <p class="muted">{{ 'wl.kpi.open' | t: { n: r.totals.open, x: r.totals.expired } }}</p>

          <div class="grid">
            <section class="page">
              <h2>{{ 'wl.reasons' | t }}</h2>
              @if (r.byReason.length) {
                <app-apex-chart [options]="reasonOpts()" [series]="reasonSeries()" [height]="300" [label]="'wl.reasons' | t" />
              } @else {
                <p class="muted">{{ 'wl.noReasons' | t }}</p>
              }
            </section>
            <section class="page">
              <h2>{{ 'wl.byMonth' | t }}</h2>
              <app-apex-chart [options]="monthOpts()" [series]="monthSeries()" [height]="300" [label]="'wl.byMonth' | t" />
            </section>
          </div>

          <section class="page flush">
            <div class="tbl">
              <table mat-table [dataSource]="r.bySource">
                <ng-container matColumnDef="source"><th mat-header-cell *matHeaderCellDef>{{ 'wl.col.source' | t }}</th><td mat-cell *matCellDef="let s">{{ 'quotes.source.' + s.source | t }}</td></ng-container>
                <ng-container matColumnDef="created"><th mat-header-cell *matHeaderCellDef class="num">{{ 'wl.col.created' | t }}</th><td mat-cell *matCellDef="let s" class="num">{{ s.created }}</td></ng-container>
                <ng-container matColumnDef="converted"><th mat-header-cell *matHeaderCellDef class="num">{{ 'wl.col.converted' | t }}</th><td mat-cell *matCellDef="let s" class="num">{{ s.converted }}</td></ng-container>
                <ng-container matColumnDef="lost"><th mat-header-cell *matHeaderCellDef class="num">{{ 'wl.col.lost' | t }}</th><td mat-cell *matCellDef="let s" class="num">{{ s.lost }}</td></ng-container>
                <ng-container matColumnDef="rate"><th mat-header-cell *matHeaderCellDef class="num">{{ 'wl.col.rate' | t }}</th><td mat-cell *matCellDef="let s" class="num">{{ i18n.number(s.winRatePct, 1) }}%</td></ng-container>
                <tr mat-header-row *matHeaderRowDef="cols"></tr>
                <tr mat-row *matRowDef="let s; columns: cols"></tr>
              </table>
            </div>
          </section>
        }
      }
    </div>`,
})
export class QuoteWinLoss {
  protected readonly i18n = inject(I18n);
  private readonly api = inject(QuotesApi);
  private readonly range = defaultWinLossRange(todayIso());
  protected readonly from = signal(this.range.from);
  protected readonly to = signal(this.range.to);
  protected readonly report = signal<WinLoss | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  protected readonly cols = ['source', 'created', 'converted', 'lost', 'rate'];
  protected readonly fromDate = computed(() => toDate(this.from()));
  protected readonly toDateValue = computed(() => toDate(this.to()));
  protected readonly rangeOk = computed(() => winLossRangeOk(this.from(), this.to()));
  private seq = 0;

  constructor() {
    this.i18n.add(FOLLOWUP_MESSAGES);
    void this.load();
  }
  protected iso(d: Date | null): string { return isoDay(d); }

  /** reads the report for the chosen range; a newer request wins over an older answer */
  async load(): Promise<void> {
    if (!this.rangeOk()) { this.error.set(this.i18n.t('wl.errRange')); return; }
    const n = ++this.seq;
    this.loading.set(true); this.error.set('');
    try {
      const r = await this.api.winLoss({ from: this.from(), to: this.to() });
      if (n === this.seq) this.report.set(r);
    } catch (e) {
      if (n === this.seq) this.error.set(e instanceof ApiError && e.status === 400 ? this.i18n.t('wl.errRange') : this.i18n.t('wl.err'));
    } finally { if (n === this.seq) this.loading.set(false); }
  }

  /** the loss reasons as a donut: the server's names, the `unknown` reason (a quote lost before part 22) in our words */
  protected readonly reasonOpts = computed(() => {
    const r = this.report();
    const labels = (r?.byReason ?? []).map((x) => (x.code === 'unknown' ? this.i18n.t('wl.unknown') : this.i18n.pick(x.ar, x.en)));
    const total = (r?.byReason ?? []).reduce((s, x) => s + x.count, 0);
    return (t: ChartTokens): ApexOptions => ({
      chart: { type: 'donut' }, labels, colors: t.ramp,
      stroke: { width: 2, colors: [t.card] },
      legend: { position: 'bottom' },
      plotOptions: { pie: { donut: { size: '64%', labels: { show: true, name: { color: t.mut }, value: { color: t.ink, fontWeight: 700 }, total: { show: true, label: this.i18n.t('wl.lost'), color: t.mut, formatter: () => String(total) } } } } },
      tooltip: { y: { formatter: (v: number) => `${v}` } },
    });
  });
  protected readonly reasonSeries = computed(() => (this.report()?.byReason ?? []).map((x) => x.count));

  /** quotes created per month, split into converted / lost / still open (created - converted - lost) */
  protected readonly monthOpts = computed(() => {
    const months = this.report()?.byMonth ?? [];
    const cats = months.map((m) => this.i18n.date(`${m.month}-01`, { month: 'short' }) + (m.month.endsWith('-01') ? ` ${m.month.slice(2, 4)}` : ''));
    return (t: ChartTokens): ApexOptions => ({
      chart: { type: 'bar', stacked: true },
      colors: [t.ok, t.bad, t.ramp[3]],
      plotOptions: { bar: { columnWidth: '58%', borderRadius: 4 } },
      xaxis: { categories: cats, labels: { rotate: 0, hideOverlappingLabels: true } },
      yaxis: { labels: { formatter: (v: number) => this.i18n.number(v) } },
      legend: { position: 'top', horizontalAlign: 'right' },
      tooltip: { shared: true, intersect: false },
    });
  });
  protected readonly monthSeries = computed(() => {
    const months = this.report()?.byMonth ?? [];
    return [
      { name: this.i18n.t('wl.converted'), data: months.map((m) => m.converted) },
      { name: this.i18n.t('wl.lost'), data: months.map((m) => m.lost) },
      { name: this.i18n.t('quotes.kpi.open'), data: months.map((m) => Math.max(0, m.created - m.converted - m.lost)) },
    ];
  });
}
