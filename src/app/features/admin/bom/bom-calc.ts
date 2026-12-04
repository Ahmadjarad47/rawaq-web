import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { I18n } from '../../../core/i18n/i18n.service';
import { Empty, KwdPipe, Pill, TPipe } from '../../../shared/ui';
import { DemandLine, processTotal, productsWithoutBom } from '../../../domain/bom/bom';
import { ProductsFacade } from '../catalog/products.facade';
import { StockFacade } from '../stock/stock.facade';
import { OrdersFacade } from '../orders/orders.facade';
import { BomFacade } from './bom.facade';

@Component({
  selector: 'app-bom-calc',
  imports: [Empty, KwdPipe, Pill, RouterLink, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './bom-calc.html',
  styleUrl: './bom-calc.scss',
})
export class BomCalc {
  protected readonly products = inject(ProductsFacade);
  protected readonly orders = inject(OrdersFacade);
  private readonly stock = inject(StockFacade);
  private readonly boms = inject(BomFacade);
  protected readonly i18n = inject(I18n);

  protected readonly mode = signal<'qty' | 'order'>('qty');
  private readonly productSel = signal('');
  protected readonly qty = signal(10);
  private readonly orderSel = signal('');
  protected readonly pid = computed(() => this.productSel() || this.products.items()[0]?.id || '');
  protected readonly oid = computed(() => this.orderSel() || this.orders.active()[0]?.id || '');

  protected readonly demand = computed<DemandLine[]>(() => {
    if (this.mode() === 'qty') return this.pid() ? [{ productId: this.pid(), qty: this.qty() }] : [];
    return this.orders.byId(this.oid())?.items.map((i) => ({ productId: i.productId, qty: i.qty })) ?? [];
  });
  protected readonly rows = computed(() => this.boms.requirements(this.demand()));
  protected readonly missing = computed(() =>
    productsWithoutBom(this.boms.items(), this.demand()).map((id) => { const p = this.products.byId(id); return p ? this.i18n.pick(p.name, p.nameEn) : id; }).join('، '));
  protected readonly totalCost = computed(() => this.rows().reduce((s, r) => s + r.cost, 0));
  protected readonly shortCount = computed(() => this.rows().filter((r) => r.shortage > 0).length);
  protected readonly hours = computed(() => {
    const mins = this.demand().reduce((s, d) => { const b = this.boms.forProduct(d.productId); return s + (b ? processTotal(b) * d.qty : 0); }, 0);
    return mins / 60;
  });

  protected item(id: string) { return this.stock.byId(id); }
  protected pname(p: { name: string; nameEn: string }): string { return this.i18n.pick(p.name, p.nameEn); }
  protected val(e: Event): string { return (e.target as HTMLSelectElement).value; }
  protected setQty(e: Event): void { this.qty.set(Math.max(0, Math.floor(+(e.target as HTMLInputElement).value || 0))); }
  protected setProduct(v: string): void { this.productSel.set(v); }
  protected setOrder(v: string): void { this.orderSel.set(v); }
}
