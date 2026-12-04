import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { Empty, KwdPipe, Pill, TPipe } from '../../../shared/ui';
import { PERIODS, Period, filterByPeriod, profitByCustomer, profitByDoorType, profitStats } from '../../../domain/accounting/accounting';
import { OrdersFacade } from '../orders/orders.facade';
import { CustomersFacade } from '../customers/customers.facade';
import { ProductsFacade } from '../catalog/products.facade';
import { CostFacade } from './cost.facade';
import { marginKind } from './margin';

@Component({
  selector: 'app-pnl-tab',
  imports: [Empty, KwdPipe, Pill, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './pnl.tab.html',
  styles: `.pad { padding: 1.2rem 1.4rem 0; }`,
})
export class PnlTab {
  private readonly orders = inject(OrdersFacade);
  private readonly costs = inject(CostFacade);
  private readonly products = inject(ProductsFacade);
  private readonly customers = inject(CustomersFacade);
  protected readonly i18n = inject(I18n);
  protected readonly periods = PERIODS;
  protected readonly period = signal<Period>('month');
  protected readonly marginKind = marginKind;

  private readonly filtered = computed(() => filterByPeriod(this.orders.items(), this.period()));
  protected readonly stats = computed(() => profitStats(this.filtered(), this.costs.items()));
  protected readonly byType = computed(() => profitByDoorType(this.filtered(), this.costs.items(), this.products.items()));
  protected readonly byCustomer = computed(() => profitByCustomer(this.filtered(), this.costs.items()));
  protected customerName(id: string): string { return this.customers.byId(id)?.name ?? id; }
  protected pct(n: number): string { return this.i18n.number(n, 1) + '%'; }
}
