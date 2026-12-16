import {
  ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, effect, inject, input, signal, untracked, viewChild,
} from '@angular/core';
import type ApexCharts from 'apexcharts';
import type { ApexOptions } from 'apexcharts';
import { Theme } from '../../core/theme/theme.service';
import { I18n } from '../../core/i18n/i18n.service';

export type { ApexOptions };
export type ApexSeries = NonNullable<ApexOptions['series']>;

/** design tokens resolved to real colours (ApexCharts needs concrete values, not CSS variables) */
export interface ChartTokens {
  ink: string; mut: string; line: string; card: string; bg: string; font: string;
  ok: string; info: string; warn: string; bad: string;
  /** charcoal → linen ramp (the admin is two-colour: categories are told apart by depth, status colours only mean status) */
  ramp: string[];
  dark: boolean;
}

const hex = (c: string): [number, number, number] | null => {
  const m = /^#?([0-9a-f]{6})$/i.exec(c.trim());
  return m ? [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)) as [number, number, number] : null;
};
/** a·w + b·(1-w) */
export const mix = (a: string, b: string, w: number): string => {
  const x = hex(a), y = hex(b);
  if (!x || !y) return a;
  return '#' + x.map((v, i) => Math.round(v * w + y[i] * (1 - w)).toString(16).padStart(2, '0')).join('');
};

export function chartTokens(el: Element = document.documentElement): ChartTokens {
  const cs = getComputedStyle(el);
  const v = (n: string, d: string) => cs.getPropertyValue(n).trim() || d;
  const ink = v('--ink', '#1C1C1A'), card = v('--card', '#FAF8F3');
  return {
    ink, card, mut: v('--mut', '#6B6A64'), line: v('--line', '#E2DCD0'), bg: v('--bg', '#F2EDE4'), font: v('--fb', 'Tajawal, sans-serif'),
    ok: v('--ok', '#2f8a62'), info: v('--info', '#3e7eb6'), warn: v('--warn', '#d69a2d'), bad: v('--bad', '#c8493d'),
    ramp: [1, 0.74, 0.54, 0.38, 0.25, 0.15].map((w) => mix(ink, card, w)),
    dark: document.documentElement.getAttribute('data-theme') === 'dark',
  };
}

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
function merge<T>(base: T, over: unknown): T {
  if (!isObj(base) || !isObj(over)) return (over === undefined ? base : over) as T;
  const out: Record<string, unknown> = { ...base };
  for (const [k, val] of Object.entries(over)) out[k] = isObj(val) && isObj(out[k]) ? merge(out[k], val) : val;
  return out as T;
}

function baseOptions(t: ChartTokens): ApexOptions {
  return {
    chart: {
      fontFamily: t.font, foreColor: t.mut, background: 'transparent', parentHeightOffset: 0,
      toolbar: { show: false }, zoom: { enabled: false }, redrawOnParentResize: true,
      animations: { enabled: true, speed: 500, dynamicAnimation: { enabled: true, speed: 650 } },
    },
    theme: { mode: t.dark ? 'dark' : 'light' },
    colors: t.ramp,
    grid: { borderColor: t.line, strokeDashArray: 3, padding: { left: 8, right: 8, top: -8 } },
    dataLabels: { enabled: false },
    stroke: { width: 2, curve: 'smooth' },
    legend: { labels: { colors: t.ink }, fontWeight: 500, markers: { size: 6, shape: 'circle' }, itemMargin: { horizontal: 8 } },
    tooltip: { theme: t.dark ? 'dark' : 'light', style: { fontFamily: t.font } },
    xaxis: { axisBorder: { color: t.line }, axisTicks: { color: t.line } },
    states: { hover: { filter: { type: 'darken' } }, active: { filter: { type: 'none' } } },
    noData: { text: '—', style: { color: t.mut } },
  };
}

/**
 * `<app-apex-chart [options] [series]>` — thin, zoneless-friendly ApexCharts host.
 * - apexcharts is imported lazily in the browser only (keeps it out of initial bundles, SSR-safe)
 * - `options` = structure (type, axes, labels…), may be a function of the resolved theme tokens
 * - `series` = data; changes go through updateSeries() so live charts animate instead of re-rendering
 * - theme (light/dark) and language changes re-apply the options with fresh tokens
 */
/** ApexCharts puts labels, categories and series names into the legend and tooltip with innerHTML: names typed by staff (lookup values, products) must not carry markup */
const noTags = <T>(v: T): T => (typeof v === 'string' ? (v.replace(/[<>]/g, '') as T) : v);
export const safeText = (o: ApexOptions): ApexOptions => {
  if (Array.isArray(o.labels)) o.labels = o.labels.map(noTags);
  const x = o.xaxis as { categories?: unknown[] } | undefined;
  if (x && Array.isArray(x.categories)) x.categories = x.categories.map(noTags);
  if (Array.isArray(o.series)) o.series = (o.series as unknown[]).map((s) => (s && typeof s === 'object' && 'name' in s ? { ...s, name: noTags((s as { name: unknown }).name) } : s)) as ApexOptions['series'];
  return o;
};

@Component({
  selector: 'app-apex-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div #el class="apex-el" dir="ltr" role="img" [attr.aria-label]="label() || null"></div>`,
  styles: `
    :host { display: block; position: relative; min-inline-size: 0; }
    .apex-el { min-block-size: var(--chart-h, 260px); }
    :host ::ng-deep .apexcharts-tooltip { box-shadow: var(--sh) !important; border-color: var(--line) !important; }
    :host ::ng-deep .apexcharts-tooltip.apexcharts-theme-light { background: var(--card); color: var(--ink); }
    :host ::ng-deep .apexcharts-tooltip-title { font-family: inherit !important; background: var(--th) !important; border-color: var(--line) !important; }
    :host ::ng-deep .apexcharts-xaxistooltip { display: none; }
  `,
  host: { '[style.--chart-h]': 'cssHeight()' },
})
export class ApexChart {
  readonly options = input.required<ApexOptions | ((t: ChartTokens) => ApexOptions)>();
  readonly series = input<ApexSeries>();
  readonly height = input<number | string>(260);
  readonly label = input('');

  private readonly el = viewChild.required<ElementRef<HTMLElement>>('el');
  private readonly theme = inject(Theme);
  private readonly i18n = inject(I18n);
  private chart: ApexCharts | null = null;
  private readonly ready = signal(false);
  private destroyed = false;
  private lastSeries: ApexSeries | undefined;

  protected cssHeight = () => (typeof this.height() === 'number' ? `${this.height()}px` : String(this.height()));

  constructor() {
    afterNextRender(async () => {
      // charts below the fold neither download apexcharts nor render (~70-120 ms of main thread each) until they are about to be seen
      await this.nearViewport();
      if (this.destroyed) return;
      const { default: Apex } = await import('apexcharts');
      if (this.destroyed) return;
      this.lastSeries = this.series();
      this.chart = new Apex(this.el().nativeElement, this.build());
      await this.chart.render();
      if (!this.destroyed) this.ready.set(true);
    });

    // structure / theme / language → full option update (no animation, it is not a data change)
    effect(() => {
      this.options(); this.theme.mode(); this.i18n.lang(); this.height();
      if (!this.ready()) return;
      // wait a frame: the theme attribute and CSS variables are applied by another effect
      requestAnimationFrame(() => untracked(() => { if (this.chart && !this.destroyed) void this.chart.updateOptions(this.build(), false, false); }));
    });

    // data → updateSeries (animated)
    effect(() => {
      const s = this.series();
      if (!this.ready() || !s || s === this.lastSeries) return;
      this.lastSeries = s;
      untracked(() => void this.chart?.updateSeries(s, true));
    });

    inject(DestroyRef).onDestroy(() => { this.destroyed = true; this.io?.disconnect(); this.chart?.destroy(); this.chart = null; });
  }

  private io: IntersectionObserver | null = null;
  /** resolves once the host is within a screen of the viewport (at once where IntersectionObserver is missing) */
  private nearViewport(): Promise<void> {
    if (typeof IntersectionObserver === 'undefined') return Promise.resolve();
    return new Promise((resolve) => {
      this.io = new IntersectionObserver((entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        this.io?.disconnect(); this.io = null;
        resolve();
      }, { rootMargin: '100% 0px' });
      this.io.observe(this.el().nativeElement);
    });
  }

  private build(): ApexOptions {
    const t = chartTokens();
    const o = this.options();
    const own = typeof o === 'function' ? o(t) : o;
    const opts = merge(baseOptions(t), own);
    opts.chart = { ...opts.chart, height: this.height() } as ApexOptions['chart'];
    const s = this.series();
    if (s) opts.series = s;
    return safeText(opts);
  }
}
