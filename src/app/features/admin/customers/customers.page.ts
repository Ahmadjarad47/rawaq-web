import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { Toast } from '../../../core/toast.service';
import { PageEvent } from '@angular/material/paginator';
import { Sort } from '@angular/material/sort';
import { debounced } from '../../../data/server-pager';
import { DocumentService, documentErrorText } from '../../../data/http/document.service';
import { Alert, Confirm, Empty, ExportFormat, ExportMenu, KwdPipe, MATERIAL_UI, PageHead, Pill, TPipe } from '../../../shared/ui';
import { CUSTOMER_TYPES, Customer, CustomerType } from '../../../domain/customers/customer';
import { CustomerStats, customerHasOrders, customerStats } from '../../../domain/orders/order';
import { DATA_MODE } from '../../../data/data.config';
import { CRM_ERR_MESSAGES, crmErrorText } from '../../../data/http/crm.errors';
import { OrdersFacade } from '../orders/orders.facade';
import { CustomersFacade } from './customers.facade';
import { MESSAGES } from './customers.i18n';
import { CustomerForm } from './customer-form';
import { CustomerDetail } from './customer-detail';
import { permChecker } from '../../../core/auth/can';
import { CUSTOMERS } from '../../../data/ports/tokens';
import { entityById, onQueryParam } from '../shared/deep-link';

@Component({
  selector: 'app-customers-page',
  imports: [PageHead, TPipe, KwdPipe, Alert, Pill, Empty, ExportMenu, CustomerForm, CustomerDetail, ...MATERIAL_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './customers.page.html',
  styles: '.neg { color: var(--bad); } .toolbar .grow-field { flex: 1 1 14rem; min-inline-size: 0; } td .row { justify-content: flex-end; }',
})
export default class CustomersPage {
  protected readonly can = permChecker();
  private readonly toast = inject(Toast);
  private readonly confirm = inject(Confirm);
  protected readonly i18n = inject(I18n);
  protected readonly facade = inject(CustomersFacade);
  protected readonly orders = inject(OrdersFacade);

  private readonly docs = inject(DocumentService);
  /** the server exports (Excel / CSV) exist only over the API */
  protected readonly http = DATA_MODE === 'http';
  protected readonly exporting = signal(false);
  protected readonly types = CUSTOMER_TYPES;
  /** SERVER paged (http): the search text, type filter and sort live in the pager's query; every change refetches one page (page 1) */
  protected readonly pager = this.facade.pager;
  protected readonly type = computed(() => this.pager.query().type);
  /** the search box text (the query follows ~300ms after the last keystroke) */
  protected readonly q = signal(this.facade.pager.query().q);
  protected readonly form = signal<Customer | 'new' | null>(null);
  protected readonly detailId = signal<string | null>(null);
  protected readonly blocked = signal<string | null>(null);

  protected readonly rows = computed(() => this.pager.rows().map((c) => ({ c, s: c.stats ?? customerStats(this.orders.items(), c.id) })));
  protected readonly filtered = computed(() => this.pager.query().type !== 'all' || !!this.pager.query().q.trim());
  protected readonly cols = ['name', 'type', 'phone', 'city', 'orders', 'total', 'paid', 'out', 'status', 'act'];
  /** the sortable headers and the API sort each one means (name, orders, total, outstanding) */
  private static readonly SORT_OF: Record<string, string> = { name: 'name', orders: 'orders', total: 'total', out: 'outstanding' };
  protected readonly sortCol = computed(() => { const k = this.pager.query().sort.replace(/^-/, ''); return Object.entries(CustomersPage.SORT_OF).find(([, v]) => v === k)?.[0] ?? 'name'; });
  protected readonly sortDir = computed(() => (this.pager.query().sort.startsWith('-') ? 'desc' : 'asc'));
  private readonly search = debounced((q: string) => { void this.pager.setQuery({ q }); }, 300);
  protected readonly detail = computed(() => this.facade.byId(this.detailId() ?? undefined));
  protected readonly editing = computed(() => { const f = this.form(); return f && f !== 'new' ? f : undefined; });

  constructor() {
    inject(I18n).add(MESSAGES);
    inject(I18n).add(CRM_ERR_MESSAGES);
    inject(DestroyRef).onDestroy(() => this.search.cancel());
    // http: the rows carry the server's order totals (and the detail reads the customer's orders on its own): no orders list is loaded.
    // mock: the totals are derived from the stored orders, so the in-memory sort/rows wait for them
    if (DATA_MODE !== 'http') {
      this.facade.statsOf = (c) => customerStats(this.orders.items(), c.id);
      void this.orders.load().then(() => this.pager.reload());
    }
    void this.facade.openList();
    // part 14: the command palette opens a customer (`?open={id}`) or the new-customer form (`?new=1`)
    const repo = inject(CUSTOMERS);
    onQueryParam('open', async (id) => { if (await entityById(this.facade, repo, id)) this.detailId.set(id); });
    onQueryParam('new', () => { if (this.can('customers.create')) this.form.set('new'); });
  }

  protected val(e: Event): string { return (e.target as HTMLInputElement).value; }
  protected setQ(e: Event): void { const v = this.val(e); this.q.set(v); this.search(v); }
  protected setType(v: string): void { void this.pager.setQuery({ type: v as CustomerType | 'all' }); }
  protected onSort(e: Sort): void {
    const k = e.direction ? CustomersPage.SORT_OF[e.active] : undefined;
    void this.pager.setQuery({ sort: k ? (e.direction === 'desc' ? '-' : '') + k : 'name' });
  }
  protected onPage(e: PageEvent): void { void this.pager.setPage(e.pageIndex, e.pageSize); }
  protected stats(c: Customer): CustomerStats { return c.stats ?? customerStats(this.orders.items(), c.id); }

  protected async remove(c: Customer): Promise<void> {
    this.blocked.set(null);
    // http: the server is the judge (its order count is authoritative); mock: the local orders
    if (DATA_MODE !== 'http' && customerHasOrders(this.orders.items(), c.id)) {
      this.blocked.set(this.i18n.t('customers.blocked', { name: c.name, n: this.stats(c).orders }));
      return;
    }
    if (!(await this.confirm.ask(this.i18n.t('customers.deleteConfirm')))) return;
    try { await this.facade.remove(c.id); } catch (e) {
      this.blocked.set(crmErrorText(e, this.i18n));
      return;
    }
    this.detailId.set(null);
    this.toast.show(this.i18n.t('common.deleted'));
  }

  /** the export menu: the server's file for the search + type filter on screen (customers.export) */
  protected async exportAs(format: ExportFormat): Promise<void> {
    if (this.exporting()) return;
    this.exporting.set(true);
    const f = { q: this.pager.query().q, type: this.pager.query().type };
    try {
      if (format === 'xlsx') await this.facade.exportXlsx(f);
      else { const csv = await this.facade.exportCsv(f); this.docs.save(new Blob([csv.startsWith('﻿') ? csv : '﻿' + csv], { type: 'text/csv;charset=utf-8' }), 'customers.csv'); }
      this.toast.show(this.i18n.t('documents.downloaded'));
    } catch (e) { this.toast.show(documentErrorText(e, this.i18n), 4000); } finally { this.exporting.set(false); }
  }
}
