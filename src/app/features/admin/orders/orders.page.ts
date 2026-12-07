import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, viewChild } from '@angular/core';
import { Router } from '@angular/router';
import { I18n } from '../../../core/i18n/i18n.service';
import { Toast } from '../../../core/toast.service';
import { Empty, KwdPipe, MATERIAL_UI, PageHead, Pill, TPipe, tableSource } from '../../../shared/ui';
import { MatPaginator } from '@angular/material/paginator';
import { MatSort } from '@angular/material/sort';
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
import { OrderForm } from './order-form';
import { OrderDetail } from './order-detail';
import { permChecker } from '../../../core/auth/can';

@Component({
  selector: 'app-orders-page',
  imports: [PageHead, TPipe, KwdPipe, FDatePipe, Pill, Empty, OrderForm, OrderDetail, ...MATERIAL_UI],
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

  protected readonly tabs = ORDER_FILTER_KEYS;
  protected readonly stages = STAGES;
  protected readonly tab = signal<OrderStatusKey | 'all'>('all');
  protected readonly q = signal('');
  protected readonly pay = signal<PaymentState | 'all'>('all');
  protected readonly sort = signal<OrderSort>('newest');
  protected readonly mode = signal<'list' | 'board'>('list');
  protected readonly openId = signal<string | null>(null);
  protected readonly creating = signal(false);
  protected readonly editing = signal<Order | null>(null);
  protected readonly statusKind = STATUS_KIND;
  protected readonly payKind = PAY_KIND;
  protected readonly now = today();

  protected readonly exporting = signal(false);
  /** http: the server's counters (they stay right whatever is loaded); mock: derived from the list */
  protected readonly counts = this.facade.statusCounts;
  protected readonly rows = computed(() =>
    sortOrders(filterOrders(this.facade.items(), { status: this.tab(), pay: this.pay(), q: this.q() }, this.lookup.orderCustomer), this.sort()),
  );
  protected readonly cols = ['id', 'customer', 'site', 'due', 'stage', 'status', 'pay', 'total', 'rem'];
  private readonly matSort = viewChild(MatSort);
  private readonly pager = viewChild(MatPaginator);
  protected readonly ds = tableSource(this.rows, {
    sort: this.matSort, paginator: this.pager,
    accessors: {
      id: (o) => orderNo(o), customer: (o) => this.lookup.orderCustomer(o), due: (o) => o.dueDate, stage: (o) => o.stage, status: (o) => statusKey(o),
      pay: (o) => paymentState(o), total: (o) => orderTotal(o), rem: (o) => orderDue(o),
    },
  });
  protected readonly columns = computed(() => {
    const active = this.rows().filter(isActive);
    return STAGES.map((key, i) => ({ key, i, list: active.filter((o) => o.stage === i) }));
  });
  protected readonly current = computed(() => this.facade.byId(this.openId() ?? undefined));

  constructor() {
    inject(I18n).add(MESSAGES);
    this.facade.load();
    this.lookup.load();
    effect(() => { const s = this.status(); this.tab.set(isStatusKey(s) ? s : 'all'); });
    effect(() => { const v = this.view(); if (v === 'board' || v === 'list') this.mode.set(v); });
    effect(() => { const o = this.open(); if (o) this.openId.set(o); });
  }

  protected setQ(e: Event): void { this.q.set((e.target as HTMLInputElement).value); }

  protected no = orderNo;
  protected total = orderTotal;
  protected due = orderDue;
  protected doors = doorCount;
  protected payOf = paymentState;
  protected keyOf = (o: Order): OrderStatusKey => statusKey(o);
  protected lateDays = (o: Order): number => (statusKey(o) === 'overdue' ? diffDays(this.now, o.dueDate) : 0);

  protected openOrder(id: string): void {
    this.openId.set(id);
    // http: the list rows carry no lines/payments and may be stale: read the order (fresh version) when it opens
    if (DATA_MODE === 'http') this.facade.openDetail(id).catch((e) => { this.toast.show(this.facade.errorText(e)); if (!this.facade.byId(id)) this.openId.set(null); });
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

  /** http: the server's CSV for the same filters/sort (orders.export permission); mock: built from the visible rows */
  protected async exportCsv(): Promise<void> {
    if (this.exporting()) return;
    this.exporting.set(true);
    try {
      const csv = DATA_MODE === 'http'
        ? await this.facade.exportCsv({ status: this.tab(), pay: this.pay(), q: this.q(), sort: this.sort() })
        : ordersCsv(this.rows(), this.lookup.orderCustomer);
      const url = URL.createObjectURL(new Blob([csv.startsWith('﻿') ? csv : '﻿' + csv], { type: 'text/csv;charset=utf-8' }));
      const a = document.createElement('a');
      a.href = url; a.download = `orders-${this.now}.csv`; a.click();
      URL.revokeObjectURL(url);
      this.toast.show(this.i18n.t('common.saved'));
    } catch (e) { this.toast.show(this.facade.errorText(e)); } finally { this.exporting.set(false); }
  }
}
