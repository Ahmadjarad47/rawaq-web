import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, viewChild } from '@angular/core';
import { MatPaginator } from '@angular/material/paginator';
import { MatSort } from '@angular/material/sort';
import { I18n } from '../../../core/i18n/i18n.service';
import { Alert, Empty, KwdPipe, MATERIAL_UI, Pill, TPipe, tableSource } from '../../../shared/ui';
import { DATA_MODE } from '../../../data/data.config';
import { InsightsApi } from '../../../data/http/insights.api';
import { ProfitReport } from '../../../data/http/insights.mapper';
import { PERIODS, Period, ProfitRow, ProfitStats, filterByPeriod, profitByCustomer, profitByDoorType, profitStats } from '../../../domain/accounting/accounting';
import { OrdersFacade } from '../orders/orders.facade';
import { CustomersFacade } from '../customers/customers.facade';
import { ProductsFacade } from '../catalog/products.facade';
import { CostFacade } from './cost.facade';
import { marginKind } from './margin';

const HTTP = DATA_MODE === 'http';
const NONE: ProfitStats = { revenue: 0, cost: 0, profit: 0, marginPct: 0, ordersCosted: 0, ordersMissingCost: 0 };
/** a profit row; http rows carry the customer's name */
type Row = ProfitRow & { customerName?: string };

@Component({
  selector: 'app-pnl-tab',
  imports: [...MATERIAL_UI, Alert, Empty, KwdPipe, Pill, TPipe],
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

  private readonly insights = HTTP ? inject(InsightsApi) : null;
  /** http: GET /insights/profit?period (the server aggregates; no orders are loaded) */
  private readonly remote = signal<ProfitReport | null>(null);

  private readonly filtered = computed(() => filterByPeriod(this.orders.items(), this.period()));
  protected readonly stats = computed<ProfitStats>(() => (HTTP ? (this.remote()?.stats ?? NONE) : profitStats(this.filtered(), this.costs.items())));
  protected readonly byType = computed<Row[]>(() => (HTTP ? (this.remote()?.byType ?? []) : profitByDoorType(this.filtered(), this.costs.items(), this.products.items())));
  protected readonly byCustomer = computed<Row[]>(() => (HTTP ? (this.remote()?.byCustomer ?? []) : profitByCustomer(this.filtered(), this.costs.items())));
  protected readonly typeCols = ['group', 'qty', 'revenue', 'cost', 'profit', 'margin'];
  protected readonly custCols = ['customer', 'revenue', 'profit', 'margin'];
  private readonly tSort = viewChild('tSort', { read: MatSort });
  private readonly tPager = viewChild('tPager', { read: MatPaginator });
  private readonly cSort = viewChild('cSort', { read: MatSort });
  private readonly cPager = viewChild('cPager', { read: MatPaginator });
  protected readonly typeDs = tableSource(this.byType, { sort: this.tSort, paginator: this.tPager, accessors: { group: (r) => r.key, margin: (r) => r.marginPct } });
  protected readonly custDs = tableSource(this.byCustomer, { sort: this.cSort, paginator: this.cPager, accessors: { customer: (r) => this.customerName(r), margin: (r) => r.marginPct } });
  protected customerName(r: Row): string { return r.customerName ?? this.customers.byId(r.key)?.name ?? r.key; }
  constructor() {
    const api = this.insights;
    if (!api) return;
    effect(() => {
      const p = this.period();
      api.profit(p).then((r) => { if (this.period() === p) this.remote.set(r); }, () => { if (this.period() === p) this.remote.set(null); });
    });
  }
  protected pct(n: number): string { return this.i18n.number(n, 1) + '%'; }
}
