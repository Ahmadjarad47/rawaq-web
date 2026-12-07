import { ChangeDetectionStrategy, Component, computed, inject, signal, viewChild } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { Toast } from '../../../core/toast.service';
import { MatPaginator } from '@angular/material/paginator';
import { MatSort } from '@angular/material/sort';
import { Alert, Confirm, Empty, KwdPipe, MATERIAL_UI, PageHead, Pill, TPipe, tableSource } from '../../../shared/ui';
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

@Component({
  selector: 'app-customers-page',
  imports: [PageHead, TPipe, KwdPipe, Alert, Pill, Empty, CustomerForm, CustomerDetail, ...MATERIAL_UI],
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

  protected readonly types = CUSTOMER_TYPES;
  protected readonly q = signal('');
  protected readonly type = signal<CustomerType | 'all'>('all');
  protected readonly form = signal<Customer | 'new' | null>(null);
  protected readonly detailId = signal<string | null>(null);
  protected readonly blocked = signal<string | null>(null);

  protected readonly rows = computed(() => {
    const s = this.q().trim().toLowerCase();
    const t = this.type();
    const all = this.orders.items();
    return this.facade.items()
      .filter((c) => (t === 'all' || c.type === t) && (!s || [c.name, c.phone, c.city ?? '', c.email ?? ''].some((x) => x.toLowerCase().includes(s))))
      .map((c) => ({ c, s: c.stats ?? customerStats(all, c.id) }));
  });
  protected readonly cols = ['name', 'type', 'phone', 'city', 'orders', 'total', 'paid', 'out', 'status', 'act'];
  private readonly sort = viewChild(MatSort);
  private readonly pager = viewChild(MatPaginator);
  protected readonly ds = tableSource(this.rows, {
    sort: this.sort, paginator: this.pager,
    accessors: {
      name: (r) => r.c.name, type: (r) => r.c.type, phone: (r) => r.c.phone, city: (r) => r.c.city ?? '', orders: (r) => r.s.orders,
      total: (r) => r.s.total, paid: (r) => r.s.paid, out: (r) => r.s.outstanding, status: (r) => r.c.status,
    },
  });
  protected readonly detail = computed(() => this.facade.byId(this.detailId() ?? undefined));
  protected readonly editing = computed(() => { const f = this.form(); return f && f !== 'new' ? f : undefined; });

  constructor() {
    inject(I18n).add(MESSAGES);
    inject(I18n).add(CRM_ERR_MESSAGES);
    this.facade.load();
    this.orders.load();
  }

  protected val(e: Event): string { return (e.target as HTMLInputElement).value; }
  protected setType(v: string): void { this.type.set(v as CustomerType | 'all'); }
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
}
