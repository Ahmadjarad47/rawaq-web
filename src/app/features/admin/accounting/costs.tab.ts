import { ChangeDetectionStrategy, Component, computed, inject, signal, viewChild } from '@angular/core';
import { MatPaginator } from '@angular/material/paginator';
import { MatSort } from '@angular/material/sort';
import { I18n } from '../../../core/i18n/i18n.service';
import { Toast } from '../../../core/toast.service';
import { Empty, KwdPipe, MATERIAL_UI, Pill, TPipe, tableSource } from '../../../shared/ui';
import { CostProfile, LOW_MARGIN_PCT, costBreakdown, isLowMargin } from '../../../domain/accounting/accounting';
import { Product } from '../../../domain/catalog/product';
import { ProductsFacade } from '../catalog/products.facade';
import { CostFacade } from './cost.facade';
import { marginKind } from './margin';
import { ApiError } from '../../../data/http/api-client';
import { setupErrorText } from '../setup/setup.errors';

type Field = 'materialCost' | 'laborCost' | 'overheadPct';

@Component({
  selector: 'app-costs-tab',
  imports: [...MATERIAL_UI, Empty, KwdPipe, Pill, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './costs.tab.html',
  styles: `.cell { inline-size: 7.5rem; } .cell input { text-align: end; }`,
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

  protected readonly cols = ['product', 'price', 'material', 'labor', 'overhead', 'unit', 'profit', 'margin'];
  protected readonly sort = viewChild(MatSort);
  protected readonly pager = viewChild(MatPaginator);
  protected readonly ds = tableSource(this.rows, {
    sort: this.sort, paginator: this.pager,
    accessors: { product: (r) => this.name(r.p), price: (r) => r.p.price, material: (r) => r.cp.materialCost, labor: (r) => r.cp.laborCost, overhead: (r) => r.cp.overheadPct, unit: (r) => r.b.unit, profit: (r) => r.b.profit, margin: (r) => r.b.marginPct },
  });
  protected readonly track = (_: number, r: { p: Product }): string => r.p.id;
  protected name(p: Product): string { return this.i18n.pick(p.name, p.nameEn); }
  protected pct(n: number): string { return this.i18n.number(n, 1) + '%'; }
  protected async edit(cp: CostProfile, field: Field, ev: Event): Promise<void> {
    const v = Math.max(0, +(ev.target as HTMLInputElement).value || 0);
    if (v === cp[field]) return;
    try { await this.costs.save({ ...cp, [field]: v }); } catch (e) {
      if (e instanceof ApiError && e.status === 412) await this.costs.refresh().catch(() => undefined);
      this.toast.show(setupErrorText(e, this.i18n), 5000);
      return;
    }
    this.toast.show(this.i18n.t('accounting.cost.saved'));
  }
}
