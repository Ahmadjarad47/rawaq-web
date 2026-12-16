import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { I18n } from '../../core/i18n/i18n.service';
import { DOOR_COLORS } from '../../domain/catalog/product';
import { Alternative, AlternativeOptions, EtaRequest, EtaResult } from '../../domain/planning/eta-engine';
import { CountUp } from '../../shared/motion';
import { Icon } from '../../shared/ui/icon';
import { TPipe } from '../../shared/pipes/t.pipe';
import { FDatePipe } from '../../shared/pipes/kwd.pipe';
import { EtaService } from './eta.service';

interface Seg { label: string; days: number; cls: string; pct: number; }

/**
 * Delivery estimate. `variant="full"` (staff): availability, confidence, time breakdown, plain-language reasons and
 * faster alternatives. `variant="customer"` (the public site, the default): the date, the working days, faster
 * options and one reassurance line; internal factory data (stock, queue, confidence, phases) never reaches a buyer.
 */
@Component({
  selector: 'app-eta-panel',
  imports: [Icon, TPipe, FDatePipe, CountUp],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './eta-panel.html',
  styleUrl: './eta-panel.scss',
})
export class EtaPanel {
  protected readonly i18n = inject(I18n);
  private readonly eta = inject(EtaService);

  readonly request = input.required<EtaRequest | null>();
  readonly options = input<AlternativeOptions>({});
  readonly compact = input(false);
  readonly variant = input<'customer' | 'full'>('customer');
  readonly showAlternatives = input(true);
  readonly pick = output<Alternative>();

  protected readonly result = computed<EtaResult | null>(() => {
    const r = this.request();
    return r && this.eta.ready() ? this.eta.estimate(r) : null;
  });
  protected readonly alternatives = computed<Alternative[]>(() => {
    const r = this.request();
    return r && this.showAlternatives() && this.eta.ready() ? this.eta.alternatives(r, this.options()) : [];
  });
  protected readonly segments = computed<Seg[]>(() => {
    const res = this.result();
    if (!res) return [];
    const total = Math.max(1, res.leadWorkDays);
    return res.breakdown.map((b, i) => ({ label: b.label, days: b.days, cls: 's' + i, pct: (b.days / total) * 100 }));
  });
  /** a known material key has a label; a stock-item id (the public snapshot carries no item names) falls back to a generic one */
  protected matName(key: string): string {
    const k = 'mat.' + key;
    const t = this.i18n.t(k);
    return t === k ? this.i18n.t('mat.other') : t;
  }
  protected readonly shortageList = computed(() => (this.result()?.shortages ?? []).map((s) => ({ ...s, name: this.matName(s.material) })));
  protected readonly reasonTexts = computed(() => {
    const res = this.result();
    if (!res) return [];
    const restock = res.shortages.reduce((m, s) => Math.max(m, s.restockDays), 0);
    const doors = this.eta.queueDoors();
    const materials = [...new Set(res.shortages.map((s) => this.matName(s.material)))].join(', ');
    return res.reasons.map((k) => this.i18n.t(k, { restock, doors, materials }));
  });

  protected readonly daysText = (n: number): string => this.days(n);
  protected days(n: number): string { return n === 1 ? this.i18n.t('eta.workDay1') : this.i18n.t('eta.workDays', { n }); }
  protected colorName(id: string | undefined): string { return id ? this.i18n.t('color.' + id) : ''; }
  protected colorHex(id: string | undefined): string { return DOOR_COLORS.find((c) => c.id === id)?.hex ?? 'transparent'; }
  protected altText(a: Alternative): string {
    const t = (k: string, p: Record<string, string | number>) => this.i18n.t(k, p);
    if (a.kind === 'color') return t(this.variant() === 'customer' ? 'eta.c.alt.color' : 'eta.alt.color', { color: this.colorName(a.color) });
    if (a.kind === 'model') {
      const model = this.i18n.pick(a.model?.ar ?? '', a.model?.en);
      return a.color && a.color !== this.request()?.color ? t('eta.alt.modelColor', { model, color: this.colorName(a.color) }) : t('eta.alt.model', { model });
    }
    return t('eta.alt.split', { now: a.splitNow ?? 0, later: a.splitLater ?? 0 });
  }
  protected savesText(a: Alternative): string { return this.i18n.t('eta.alt.saves', { n: a.daysSaved, date: this.i18n.date(a.deliveryDate) }); }
}
