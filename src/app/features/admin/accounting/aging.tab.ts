import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Empty, KwdPipe, TPipe } from '../../../shared/ui';
import { agingTotals, receivablesAging } from '../../../domain/accounting/accounting';
import { OrdersFacade } from '../orders/orders.facade';
import { CustomersFacade } from '../customers/customers.facade';

@Component({
  selector: 'app-aging-tab',
  imports: [Empty, KwdPipe, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './aging.tab.html',
  styles: `td.neg { color: var(--bad); }`,
})
export class AgingTab {
  private readonly orders = inject(OrdersFacade);
  private readonly customers = inject(CustomersFacade);
  protected readonly rows = computed(() => receivablesAging(this.orders.items()));
  protected readonly totals = computed(() => agingTotals(this.rows()));
  protected name(id: string): string { return this.customers.byId(id)?.name ?? id; }
}
