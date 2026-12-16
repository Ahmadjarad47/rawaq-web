import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { MATERIAL_UI, PageHead, TPipe } from '../../../shared/ui';
import { ProductsFacade } from '../catalog/products.facade';
import { StockFacade } from '../stock/stock.facade';
import { OrdersFacade } from '../orders/orders.facade';
import { CostFacade } from '../accounting/cost.facade';
import { AuthService } from '../../../core/auth/auth.service';
import { BomFacade } from './bom.facade';
import { MESSAGES } from './bom.i18n';
import { BomEditor } from './bom-editor';
import { BomCalc } from './bom-calc';

type Tab = 'editor' | 'calc';

@Component({
  selector: 'app-bom-page',
  imports: [...MATERIAL_UI, PageHead, TPipe, BomEditor, BomCalc],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './bom.page.html',
  styles: `.tab-body { padding-block-start: 1.25rem; }`,
})
export default class Page {
  protected readonly tabs: Tab[] = ['editor', 'calc'];
  protected readonly tab = signal<Tab>('editor');
  constructor() {
    inject(I18n).add(MESSAGES);
    const auth = inject(AuthService);
    for (const f of [inject(ProductsFacade), inject(StockFacade), inject(OrdersFacade), inject(BomFacade)]) void f.load();
    // the cost profiles need accounting.view on the API: other roles would get 403 and see a false "no cost profile"
    if (auth.can('accounting.view')) void inject(CostFacade).load();
  }
}
