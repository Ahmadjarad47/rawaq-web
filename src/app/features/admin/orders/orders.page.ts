import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { I18n } from '../../../core/i18n/i18n.service';
import { Toast } from '../../../core/toast.service';
import { documentErrorText } from '../../../data/http/document.service';
import { Empty, ExportFormat, ExportMenu, KwdPipe, MATERIAL_UI, PageHead, Pill, TPipe } from '../../../shared/ui';
import { PageEvent } from '@angular/material/paginator';
import { Sort } from '@angular/material/sort';
import { debounced } from '../../../data/server-pager';
import { FDatePipe } from '../../../shared/pipes/kwd.pipe';
import {
  ORDER_FILTER_KEYS, Order, OrderSort, OrderStatusKey, PaymentState, STAGES, doorCount, filterOrders, isActive, isStatusKey, orderDue, orderNo, orderTotal,
  ordersCsv, paymentState, sortOrders, statusKey,
} from '../../../domain/orders/order';
import { diffDays, today } from '../../../domain/shared/dates';
import { DATA_MODE } from '../../../data/data.config';
import { OrdersFacade } from './orders.facade';
import { OrderLookup, PAY_KIND, STATUS_KIND } from './order-ui';
import { MESSAGES } from './orders.i18n';
import { MESSAGES as PROJECT_MESSAGES } from '../projects/projects.i18n';
import { OrderForm } from './order-form';
import { OrderDetail } from './order-detail';
import { permChecker } from '../../../core/auth/can';
import { onQueryParam } from '../shared/deep-link';

@Component({
  selector: 'app-orders-page',
  imports: [PageHead, TPipe, KwdPipe, FDatePipe, Pill, Empty, ExportMenu, OrderForm, OrderDetail, RouterLink, ...MATERIAL_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './orders.page.html',
  styleUrl: './orders.page.scss',
})
export default class OrdersPage {
  protected readonly can = permChecker();
  private readonly router = inject(Router);
  private readonly toast = inject(Toast);
  protected readonly i18n = inject(I18n);
  protected readonly facade = inject(OrdersFacade);
  protected readonly lookup = inject(OrderLookup);

  /** route query params (withComponentInputBinding) */
  readonly status = input<string>();
  readonly view = input<string>();
  readonly open = input<string>();
  /** ?projectId= shows the orders of one contract project (docs/modules/20-projects.md) */
  readonly projectId = input<string>();

  protected readonly tabs = ORDER_FILTER_KEYS;
  protected readonly stages = STAGES;
  /** the list is SERVER paged: the tab, payment filter, search and sort live in the pager's query and every change refetches one page (page 1) */
  protected readonly pager = this.facade.pager;
  protected readonly tab = computed(() => this.pager.query().status);
  protected readonly pay = computed(() => this.pager.query().pay);
  protected readonly sort = computed(() => this.pager.query().sort);
  /** the search box text (the query follows ~300ms after the last keystroke) */
  protected readonly qText = signal(this.facade.pager.query().q);
  protected readonly mode = signal<'list' | 'board'>('list');
  protected readonly openId = signal<string | null>(null);
  /** http: the id whose detail (lines, payments, fresh version) arrived; the modal opens with it */
  private readonly detailFor = signal<string | null>(null);
  protected readonly creating = signal(false);
  protected readonly editing = signal<Order | null>(null);
  protected readonly statusKind = STATUS_KIND;
  protected readonly payKind = PAY_KIND;
  protected readonly now = today();

  protected readonly exporting = signal(false);
  /** http: the server's counters (they stay right whatever is loaded); mock: derived from the list */
  protected readonly counts = this.facade.statusCounts;
  protected readonly rows = this.pager.rows;
  protected readonly filtered = computed(() => { const q = this.pager.query(); return q.status !== 'all' || q.pay !== 'all' || !!q.q.trim() || !!q.projectId; });
  /** the project sits under the order number and the site under the customer name (two columns less, so the money columns fit at 1440) */
  protected readonly cols = ['id', 'customer', 'due', 'stage', 'status', 'pay', 'total', 'rem'];
  /** the sortable headers and the API sort each one means (the API sorts newest | due | amount only) */
  private static readonly SORT_OF: Record<string, OrderSort> = { id: 'newest', due: 'due', total: 'amount' };
  protected readonly sortCol = computed(() => ({ newest: 'id', due: 'due', amount: 'total' })[this.sort()]);
  protected readonly sortDir = computed(() => (this.sort() === 'due' ? 'asc' : 'desc'));
  protected readonly columns = computed(() => {
    const active = this.rows().filter(isActive);
    return STAGES.map((key, i) => ({ key, i, list: active.filter((o) => o.stage === i) }));
  });
  private readonly search = debounced((q: string) => { void this.pager.setQuery({ q }); }, 300);
  protected readonly current = computed(() => {
    const id = this.openId() ?? undefined;
    return id && (DATA_MODE !== 'http' || this.detailFor() === id) ? this.facade.byId(id) : undefined;
  });

  constructor() {
    inject(I18n).add(MESSAGES);
    inject(I18n).add(PROJECT_MESSAGES);
    inject(DestroyRef).onDestroy(() => this.search.cancel());
    void this.facade.openList();
    void this.lookup.load();
    effect(() => { const s = this.status(); untracked(() => { void this.pager.setQuery({ status: isStatusKey(s) ? s : 'all' }); }); });
    effect(() => { const id = this.projectId() || undefined; untracked(() => { void this.pager.setQuery({ projectId: id }); }); });
    effect(() => { const v = this.view(); if (v === 'board' || v === 'list') this.mode.set(v); });
    effect(() => { const o = this.open(); if (o) untracked(() => this.openOrder(o)); });
    // part 14: `?new=1` (the command palette) opens the new-order form
    onQueryParam('new', () => { if (this.can('orders.create')) this.creating.set(true); });
  }

  protected clearProject(): void { void this.router.navigate([], { queryParams: { projectId: null }, queryParamsHandling: 'merge', replaceUrl: true }); }
  protected setQ(e: Event): void { const v = (e.target as HTMLInputElement).value; this.qText.set(v); this.search(v); }
  protected setTab(v: OrderStatusKey | 'all'): void { void this.pager.setQuery({ status: v }); }
  protected setPay(v: PaymentState | 'all'): void { void this.pager.setQuery({ pay: v }); }
  protected setSort(v: OrderSort): void { void this.pager.setQuery({ sort: v }); }
  protected onSort(e: Sort): void { this.setSort(e.direction ? (OrdersPage.SORT_OF[e.active] ?? 'newest') : 'newest'); }
  protected onPage(e: PageEvent): void { void this.pager.setPage(e.pageIndex, e.pageSize); }

  protected no = orderNo;
  protected total = orderTotal;
  protected due = orderDue;
  protected doors = doorCount;
  protected payOf = paymentState;
  protected keyOf = (o: Order): OrderStatusKey => statusKey(o);
  protected lateDays = (o: Order): number => (statusKey(o) === 'overdue' ? diffDays(this.now, o.dueDate) : 0);

  protected openOrder(id: string): void {
    this.openId.set(id);
    // http: the list rows carry no lines/payments and may be stale: read the order (fresh version) when it opens, the modal appears with it
    if (DATA_MODE === 'http') {
      this.detailFor.set(null);
      this.facade.openDetail(id).then(() => { if (this.openId() === id) this.detailFor.set(id); }, (e) => { this.toast.show(this.facade.errorText(e)); if (this.openId() === id) this.openId.set(null); });
    }
  }
  protected closeOrder(): void {
    this.openId.set(null);
    if (this.open()) this.router.navigate([], { queryParams: { open: null }, queryParamsHandling: 'merge', replaceUrl: true });
  }
  protected async startEdit(o: Order): Promise<void> {
    // http: never edit from a list row (it has the lines but not the notes/phone, and may be stale): read the order first (fresh version)
    if (DATA_MODE === 'http') { try { await this.facade.openDetail(o.id); } catch (e) { this.toast.show(this.facade.errorText(e)); return; } }
    this.openId.set(null); this.editing.set(this.facade.byId(o.id) ?? o);
  }

  /** the export menu: Excel (server styled file; the demo has none) or CSV */
  protected async exportAs(format: ExportFormat): Promise<void> {
    if (format === 'xlsx') await this.exportXlsx(); else await this.exportCsv();
  }
  /** http: the server's styled Excel for the same filters/sort (orders.export permission) */
  private async exportXlsx(): Promise<void> {
    if (this.exporting()) return;
    this.exporting.set(true);
    try {
      await this.facade.exportXlsx({ status: this.tab(), pay: this.pay(), q: this.pager.query().q, sort: this.sort() });
      this.toast.show(this.i18n.t('documents.downloaded'));
    } catch (e) { this.toast.show(documentErrorText(e, this.i18n), 4000); } finally { this.exporting.set(false); }
  }
  /** http: the server's CSV for the same filters/sort (orders.export permission); mock: built from the visible rows */
  private async exportCsv(): Promise<void> {
    if (this.exporting()) return;
    this.exporting.set(true);
    try {
      const csv = DATA_MODE === 'http'
        ? await this.facade.exportCsv({ status: this.tab(), pay: this.pay(), q: this.pager.query().q, sort: this.sort() })
        : ordersCsv(sortOrders(filterOrders(this.facade.items(), { status: this.tab(), pay: this.pay(), q: this.pager.query().q }, this.lookup.orderCustomer), this.sort()), this.lookup.orderCustomer);
      const url = URL.createObjectURL(new Blob([csv.startsWith('﻿') ? csv : '﻿' + csv], { type: 'text/csv;charset=utf-8' }));
      const a = document.createElement('a');
      a.href = url; a.download = `orders-${this.now}.csv`; a.click();
      URL.revokeObjectURL(url);
      this.toast.show(this.i18n.t('common.saved'));
    } catch (e) { this.toast.show(this.facade.errorText(e)); } finally { this.exporting.set(false); }
  }
}
