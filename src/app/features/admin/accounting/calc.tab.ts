import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { Empty, KwdPipe, Pill, TPipe } from '../../../shared/ui';
import { Quote, isLowMargin, quote, unitCost } from '../../../domain/accounting/accounting';
import { newId } from '../../../domain/shared/dates';
import { ProductsFacade } from '../catalog/products.facade';
import { CostFacade } from './cost.facade';
import { marginKind } from './margin';

interface Scenario { id: string; product: string; qty: number; discountPct: number; vatPct: number; q: Quote; hasCost: boolean; }

@Component({
  selector: 'app-calc-tab',
  imports: [Empty, KwdPipe, Pill, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './calc.tab.html',
  styles: `.pad { padding: 1.2rem 1.4rem 0; }`,
})
export class CalcTab {
  protected readonly products = inject(ProductsFacade);
  private readonly costs = inject(CostFacade);
  protected readonly i18n = inject(I18n);
  protected readonly marginKind = marginKind;
  protected readonly isLow = isLowMargin;

  protected readonly productId = signal('');
  protected readonly qty = signal(10);
  protected readonly discountPct = signal(0);
  protected readonly vatPct = signal(0);
  protected readonly scenarios = signal<Scenario[]>([]);

  protected readonly product = computed(() => this.products.items().find((p) => p.id === this.productId()) ?? this.products.items()[0]);
  private readonly profile = computed(() => { const p = this.product(); return p ? this.costs.items().find((c) => c.productId === p.id) : undefined; });
  protected readonly hasCost = computed(() => !!this.profile());
  protected readonly q = computed(() => quote({
    unitPrice: this.product()?.price ?? 0, qty: this.qty(), discountPct: this.discountPct(), vatPct: this.vatPct(),
    unitCost: this.profile() ? unitCost(this.profile()!) : 0,
  }));

  protected pick(e: Event): string { return (e.target as HTMLSelectElement).value; }
  protected name(id: string): string { const p = this.products.byId(id); return p ? this.i18n.pick(p.name, p.nameEn) : id; }
  protected num(e: Event): number { return +(e.target as HTMLInputElement).value || 0; }
  protected pct(n: number): string { return this.i18n.number(n, 1) + '%'; }
  protected save(): void {
    const p = this.product();
    if (!p) return;
    this.scenarios.update((l) => [{ id: newId('s'), product: this.name(p.id), qty: this.qty(), discountPct: this.discountPct(), vatPct: this.vatPct(), q: this.q(), hasCost: this.hasCost() }, ...l]);
  }
  protected remove(id: string): void { this.scenarios.update((l) => l.filter((s) => s.id !== id)); }
}
