import { MarginBadge } from '../accounting/margin-badge';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { PageEvent } from '@angular/material/paginator';
import { Sort } from '@angular/material/sort';
import { debounced } from '../../../data/server-pager';
import { I18n } from '../../../core/i18n/i18n.service';
import { Toast } from '../../../core/toast.service';
import { ActivityFacade } from '../../../core/activity.facade';
import { Order, nextOrderId } from '../../../domain/orders/order';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Customer } from '../../../domain/customers/customer';
import { Quote, QUOTE_STATUSES, QuoteStatus } from '../../../domain/quotes/quote';
import { addDays, newId, today } from '../../../domain/shared/dates';
import { CustomersFacade } from '../customers/customers.facade';
import { OrdersFacade } from '../orders/orders.facade';
import { QuotesFacade } from '../../site/quotes.facade';
import { DATA_MODE } from '../../../data/data.config';
import { CRM_ERR_MESSAGES, crmErrorText } from '../../../data/http/crm.errors';
import { ORDER_ERR_MESSAGES } from '../../../data/http/orders.errors';
import { Alert, Confirm, Empty, FDatePipe, KwdPipe, MATERIAL_UI, Modal, PageHead, Pill, PillKind, TPipe } from '../../../shared/ui';
import { MESSAGES } from './quotes.i18n';
import { Door3dModal } from '../shared/door-3d-modal';
import { Door3dRequest } from '../shared/door-3d.helpers';
import { registerDoor3dI18n } from '../shared/door-3d.i18n';
import { specFromQuoteLine } from '../../../shared/three/door-spec';
import { permChecker } from '../../../core/auth/can';

const KIND: Record<QuoteStatus, PillKind> = { new: 'info', contacted: 'warn', converted: 'ok', lost: 'neutral' };

@Component({
  selector: 'app-quotes-page',
  imports: [Alert, Empty, FDatePipe, KwdPipe, Modal, PageHead, Pill, RouterLink, TPipe, Door3dModal, MarginBadge, ...MATERIAL_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './quotes.page.html',
  styles: `.source-field { min-inline-size: 11rem; } .filters { max-inline-size: 100%; overflow-x: auto; } .filters b { margin-inline-start: .4rem; }`,
})
export default class QuotesPage {
  protected readonly can = permChecker();
  protected readonly i18n = inject(I18n);
  protected readonly facade = inject(QuotesFacade);
  private readonly orders = inject(OrdersFacade);
  private readonly customers = inject(CustomersFacade);
  private readonly activity = inject(ActivityFacade);
  private readonly toast = inject(Toast);
  private readonly confirm = inject(Confirm);
  protected readonly http = DATA_MODE === 'http';

  protected readonly statuses = QUOTE_STATUSES;
  protected readonly sources: Quote['source'][] = ['configurator', 'contact', 'survey'];
  protected readonly source = computed(() => this.pager.query().source);
  /** SERVER paged: the status tab, the search text and the sort live in the pager's query; every change refetches one page (page 1) */
  protected readonly pager = this.facade.pager;
  protected readonly tab = computed(() => this.pager.query().status);
  protected readonly q = signal(this.facade.pager.query().q);
  protected readonly openId = signal<string | null>(null);
  /** http: the list rows carry no lines; the detail is fetched when a row opens */
  protected readonly detailLoading = signal(false);
  protected readonly busy = signal(false);
  protected readonly view3d = signal<Door3dRequest | null>(null);
  protected readonly list = this.pager.rows;
  protected readonly selected = computed(() => this.facade.byId(this.openId() ?? undefined));
  protected readonly cols = ['id', 'customer', 'source', 'doors', 'total', 'eta', 'date', 'status'];
  protected readonly lineCols = ['line', 'qty', 'price', 'total', 'view'];
  /** the sortable headers and the API sort each one means (newest | total | eta) */
  private static readonly SORT_OF: Record<string, 'newest' | 'total' | 'eta'> = { id: 'newest', date: 'newest', total: 'total', eta: 'eta' };
  protected readonly sortCol = computed(() => ({ newest: 'date', total: 'total', eta: 'eta' })[this.pager.query().sort]);
  protected readonly sortDir = computed(() => (this.pager.query().sort === 'eta' ? 'asc' : 'desc'));
  private readonly search = debounced((q: string) => { void this.pager.setQuery({ q }); }, 300);
  protected readonly openValue = computed(() => this.facade.summary().openValue);
  protected readonly convertedCount = computed(() => this.facade.summary().converted);
  protected readonly openCount = computed(() => this.facade.summary().new + this.facade.summary().contacted);

  constructor() {
    inject(I18n).add(MESSAGES);
    inject(I18n).add(CRM_ERR_MESSAGES);
    inject(I18n).add(ORDER_ERR_MESSAGES);
    registerDoor3dI18n();
    inject(DestroyRef).onDestroy(() => this.search.cancel());
    void this.facade.openList();
    const open = inject(ActivatedRoute).snapshot.queryParamMap.get('open');
    if (open) void this.open(open);
    // mock converts quotes in the browser (needs the stored orders/customers); http converts on the server
    if (!this.http) { void this.orders.load(); void this.customers.load(); }
  }
  protected setSource(v: Quote['source'] | ''): void { void this.pager.setQuery({ source: v }); }
  protected setTab(v: QuoteStatus | 'all'): void { void this.pager.setQuery({ status: v }); }
  protected setQ(e: Event): void { const v = (e.target as HTMLInputElement).value; this.q.set(v); this.search(v); }
  protected onSort(e: Sort): void { void this.pager.setQuery({ sort: e.direction ? (QuotesPage.SORT_OF[e.active] ?? 'newest') : 'newest' }); }
  protected onPage(e: PageEvent): void { void this.pager.setPage(e.pageIndex, e.pageSize); }
  protected readonly filtered = computed(() => this.pager.query().status !== 'all' || !!this.pager.query().source || !!this.pager.query().q.trim());
  protected kind = (s: QuoteStatus): PillKind => KIND[s];
  protected count = (t: QuoteStatus | 'all'): number => this.facade.summary()[t];
  protected doors = (q: Quote): number => q.doorCount ?? q.lines.reduce((s, l) => s + l.qty, 0);
  protected digits = (p: string): string => p.replace(/\D/g, '');
  protected accSum = (l: Quote['lines'][number]): number => l.accessories.reduce((s, a) => s + a.price, 0);

  protected show3d(q: Quote, l: Quote['lines'][number]): void {
    this.view3d.set({ spec: specFromQuoteLine(l), heading: this.i18n.pick(l.productName, l.productNameEn), subtitle: `${q.no} · ${q.customerName}` });
  }
  /** Escape/overlay closes only the top modal while the 3D viewer is open */
  protected closeDetail(): void { if (!this.view3d()) this.openId.set(null); }

  protected async open(id: string): Promise<void> {
    this.openId.set(id);
    if (!this.http) return;
    this.detailLoading.set(true);
    try { await this.facade.openDetail(id); } catch (e) { this.toast.show(crmErrorText(e, this.i18n)); this.openId.set(null); } finally { this.detailLoading.set(false); }
  }

  protected async setStatus(q: Quote, s: QuoteStatus): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    try { await this.facade.setStatus(q.id, s); } catch (e) { this.toast.show(crmErrorText(e, this.i18n)); return; } finally { this.busy.set(false); }
    this.toast.show(this.i18n.t('common.saved'));
  }

  /** http: only new/lost quotes that were not converted can be deleted (spam) */
  protected canDelete = (q: Quote): boolean => this.http && (q.status === 'new' || q.status === 'lost');
  protected async remove(q: Quote): Promise<void> {
    if (this.busy() || !(await this.confirm.ask(this.i18n.t('quotes.deleteConfirm', { id: q.no })))) return;
    this.busy.set(true);
    try { await this.facade.remove(q.id); } catch (e) { this.toast.show(crmErrorText(e, this.i18n)); return; } finally { this.busy.set(false); }
    this.toast.show(this.i18n.t('common.deleted'));
    this.openId.set(null);
  }

  /** http: the server finds/creates the customer by phone, creates the order and marks the quote converted (one transaction) */
  private async convertHttp(q: Quote): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    try {
      const r = await this.facade.convert(q.id);
      // the new order (and the customer, when the phone was new) exist on the server only: bring them into the stores
      await Promise.all([this.orders.refresh(), r.customerCreated ? this.customers.refresh() : Promise.resolve()]).catch(() => undefined);
      this.toast.show(this.i18n.t('quotes.converted', { id: r.orderNo }));
      this.openId.set(null);
    } catch (e) {
      this.toast.show(crmErrorText(e, this.i18n));
    } finally { this.busy.set(false); }
  }

  /** Finds (by phone) or creates the customer, then creates a pending order from the quote lines. */
  protected async convert(q: Quote): Promise<void> {
    if (!q.lines.length) return;
    if (this.http) return this.convertHttp(q);
    let c = this.customers.items().find((x) => this.digits(x.phone) === this.digits(q.phone));
    if (!c) {
      const nc: Customer = { id: newId('c'), name: q.customerName, type: 'individual', phone: q.phone, email: q.email, city: q.city, status: 'active', createdAt: today() };
      c = await this.customers.save(nc);
    }
    const order: Order = {
      id: nextOrderId(this.orders.items()), customerId: c.id, site: q.city || '—', status: 'pending', stage: 0,
      createdAt: today(), dueDate: q.eta || addDays(today(), 14), payments: [], notes: `${q.id} — ${q.notes ?? ''}`.trim(),
      items: q.lines.map((l) => ({ productId: l.productId, qty: l.qty, unitPrice: +(l.unitPrice + this.accSum(l)).toFixed(3), color: l.color, width: l.width, height: l.height })),
    };
    await this.orders.save(order);
    await this.facade.setStatus(q.id, 'converted');
    await this.activity.log('order', `طلب جديد ${order.id} من عرض ${q.no}`, `New order ${order.id} from quote ${q.no}`);
    this.toast.show(this.i18n.t('quotes.converted', { id: order.id }));
    this.openId.set(null);
  }
}
