import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { Toast } from '../../../core/toast.service';
import { Empty, KwdPipe, Pill, TPipe } from '../../../shared/ui';
import { CostProfile, LOW_MARGIN_PCT, costBreakdown, isLowMargin } from '../../../domain/accounting/accounting';
import { Product } from '../../../domain/catalog/product';
import { ProductsFacade } from '../catalog/products.facade';
import { CostFacade } from './cost.facade';
import { marginKind } from './margin';

type Field = 'materialCost' | 'laborCost' | 'overheadPct';

@Component({
  selector: 'app-costs-tab',
  imports: [Empty, KwdPipe, Pill, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './costs.tab.html',
  styles: `.cell { inline-size: 7.5rem; min-block-size: 36px; text-align: end; }`,
})
export class CostsTab {
  private readonly products = inject(ProductsFacade);
  private readonly costs = inject(CostFacade);
  private readonly toast = inject(Toast);
  protected readonly i18n = inject(I18n);
  protected readonly threshold = LOW_MARGIN_PCT;
  protected readonly lowOnly = signal(false);
  protected readonly marginKind = marginKind;

  private readonly all = computed(() => this.products.items().map((p) => {
    const cp = this.costs.items().find((c) => c.productId === p.id) ?? { id: 'cp-' + p.id, productId: p.id, materialCost: 0, laborCost: 0, overheadPct: 0 };
    const hasProfile = this.costs.items().some((c) => c.productId === p.id);
    const b = costBreakdown(cp, p.price);
    return { p, cp, hasProfile, b, low: hasProfile && isLowMargin(b.marginPct) };
  }));
  protected readonly rows = computed(() => (this.lowOnly() ? this.all().filter((r) => r.low) : this.all()));
  protected readonly lowCount = computed(() => this.all().filter((r) => r.low).length);

  protected name(p: Product): string { return this.i18n.pick(p.name, p.nameEn); }
  protected pct(n: number): string { return this.i18n.number(n, 1) + '%'; }
  protected async edit(cp: CostProfile, field: Field, ev: Event): Promise<void> {
    const v = Math.max(0, +(ev.target as HTMLInputElement).value || 0);
    if (v === cp[field]) return;
    await this.costs.save({ ...cp, [field]: v });
    this.toast.show(this.i18n.t('accounting.cost.saved'));
  }
}
