import { ChangeDetectionStrategy, Component, computed, inject, viewChild } from '@angular/core';
import { MatPaginator } from '@angular/material/paginator';
import { MatSort } from '@angular/material/sort';
import { Empty, KwdPipe, MATERIAL_UI, TPipe, tableSource } from '../../../shared/ui';
import { agingTotals, receivablesAging } from '../../../domain/accounting/accounting';
import { OrdersFacade } from '../orders/orders.facade';
import { CustomersFacade } from '../customers/customers.facade';

@Component({
  selector: 'app-aging-tab',
  imports: [...MATERIAL_UI, Empty, KwdPipe, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './aging.tab.html',
  styles: `td.neg { color: var(--bad); }`,
})
export class AgingTab {
  private readonly orders = inject(OrdersFacade);
  private readonly customers = inject(CustomersFacade);
  protected readonly rows = computed(() => receivablesAging(this.orders.items()));
  protected readonly totals = computed(() => agingTotals(this.rows()));
  protected readonly cols = ['customer', 'b30', 'b60', 'b90', 'total'];
  protected readonly sort = viewChild(MatSort);
  protected readonly pager = viewChild(MatPaginator);
  protected readonly ds = tableSource(this.rows, { sort: this.sort, paginator: this.pager, accessors: { customer: (r) => this.name(r.customerId) } });
  protected name(id: string): string { return this.customers.byId(id)?.name ?? id; }
}
