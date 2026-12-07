import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { DATA_MODE } from '../../../data/data.config';
import { MATERIAL_UI, PageHead, TPipe } from '../../../shared/ui';
import { OrdersFacade } from '../orders/orders.facade';
import { CustomersFacade } from '../customers/customers.facade';
import { ProductsFacade } from '../catalog/products.facade';
import { CostFacade } from './cost.facade';
import { MESSAGES } from './accounting.i18n';
import { PnlTab } from './pnl.tab';
import { CostsTab } from './costs.tab';
import { AgingTab } from './aging.tab';
import { CalcTab } from './calc.tab';

type Tab = 'pnl' | 'cost' | 'aging' | 'calc';

@Component({
  selector: 'app-accounting-page',
  imports: [...MATERIAL_UI, PageHead, TPipe, PnlTab, CostsTab, AgingTab, CalcTab],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './accounting.page.html',
  styles: `.tab-body { padding-block-start: 1rem; }`,
})
export default class Page {
  protected readonly tabs: Tab[] = ['pnl', 'cost', 'aging', 'calc'];
  protected readonly tab = signal<Tab>('pnl');
  constructor() {
    inject(I18n).add(MESSAGES);
    // http: the profit and aging reports are server aggregates (insights), so the orders and customers are not loaded here
    const stores = DATA_MODE === 'http' ? [inject(ProductsFacade), inject(CostFacade)] : [inject(OrdersFacade), inject(CustomersFacade), inject(ProductsFacade), inject(CostFacade)];
    for (const f of stores) void f.load();
  }
}
