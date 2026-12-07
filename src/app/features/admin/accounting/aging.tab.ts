import { ChangeDetectionStrategy, Component, computed, inject, signal, viewChild } from '@angular/core';
import { MatPaginator } from '@angular/material/paginator';
import { MatSort } from '@angular/material/sort';
import { Empty, KwdPipe, MATERIAL_UI, TPipe, tableSource } from '../../../shared/ui';
import { DATA_MODE } from '../../../data/data.config';
import { InsightsApi } from '../../../data/http/insights.api';
import { AgingReport } from '../../../data/http/insights.mapper';
import { AgingRow, agingTotals, receivablesAging } from '../../../domain/accounting/accounting';
import { OrdersFacade } from '../orders/orders.facade';
import { CustomersFacade } from '../customers/customers.facade';

const HTTP = DATA_MODE === 'http';
type Row = AgingRow & { customerName?: string };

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
  private readonly insights = HTTP ? inject(InsightsApi) : null;
  /** http: GET /insights/receivables-aging (rows per customer + totals, computed in SQL) */
  private readonly remote = signal<AgingReport | null>(null);
  protected readonly rows = computed<Row[]>(() => (HTTP ? (this.remote()?.rows ?? []) : receivablesAging(this.orders.items())));
  protected readonly totals = computed(() => (HTTP ? (this.remote()?.totals ?? agingTotals([])) : agingTotals(this.rows())));
  protected readonly cols = ['customer', 'b30', 'b60', 'b90', 'total'];
  protected readonly sort = viewChild(MatSort);
  protected readonly pager = viewChild(MatPaginator);
  protected readonly ds = tableSource(this.rows, { sort: this.sort, paginator: this.pager, accessors: { customer: (r) => this.name(r) } });
  constructor() { this.insights?.receivablesAging().then((r) => this.remote.set(r), () => this.remote.set(null)); }
  protected name(r: Row): string { return r.customerName ?? this.customers.byId(r.customerId)?.name ?? r.customerId; }
}
