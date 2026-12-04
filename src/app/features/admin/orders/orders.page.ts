import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import { I18n } from '../../../core/i18n/i18n.service';
import { Toast } from '../../../core/toast.service';
import { Empty, Icon, KwdPipe, PageHead, Pill, TPipe } from '../../../shared/ui';
import { FDatePipe } from '../../../shared/pipes/kwd.pipe';
import {
  ORDER_FILTER_KEYS, Order, OrderSort, OrderStatusKey, PaymentState, STAGES, doorCount, filterOrders, isActive, isStatusKey, orderDue, orderTotal,
  ordersCsv, paymentState, sortOrders, statusCounts, statusKey,
} from '../../../domain/orders/order';
import { diffDays, today } from '../../../domain/shared/dates';
import { OrdersFacade } from './orders.facade';
import { OrderLookup, PAY_KIND, STATUS_KIND } from './order-ui';
import { MESSAGES } from './orders.i18n';
import { OrderForm } from './order-form';
import { OrderDetail } from './order-detail';

@Component({
  selector: 'app-orders-page',
  imports: [PageHead, TPipe, KwdPipe, FDatePipe, Icon, Pill, Empty, OrderForm, OrderDetail],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './orders.page.html',
  styleUrl: './orders.page.scss',
})
export default class OrdersPage {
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

  protected readonly counts = computed(() => statusCounts(this.facade.items()));
  protected readonly rows = computed(() =>
    sortOrders(filterOrders(this.facade.items(), { status: this.tab(), pay: this.pay(), q: this.q() }, this.lookup.orderCustomer), this.sort()),
  );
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
  protected setPay(e: Event): void { this.pay.set((e.target as HTMLSelectElement).value as PaymentState | 'all'); }
  protected setSort(e: Event): void { this.sort.set((e.target as HTMLSelectElement).value as OrderSort); }

  protected total = orderTotal;
  protected due = orderDue;
  protected doors = doorCount;
  protected payOf = paymentState;
  protected keyOf = (o: Order): OrderStatusKey => statusKey(o);
  protected lateDays = (o: Order): number => (statusKey(o) === 'overdue' ? diffDays(this.now, o.dueDate) : 0);

  protected openOrder(id: string): void { this.openId.set(id); }
  protected closeOrder(): void {
    this.openId.set(null);
    if (this.open()) this.router.navigate([], { queryParams: { open: null }, queryParamsHandling: 'merge', replaceUrl: true });
  }
  protected startEdit(o: Order): void { this.openId.set(null); this.editing.set(o); }

  protected exportCsv(): void {
    const csv = ordersCsv(this.rows(), this.lookup.orderCustomer);
    const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url; a.download = `orders-${this.now}.csv`; a.click();
    URL.revokeObjectURL(url);
    this.toast.show(this.i18n.t('common.saved'));
  }
}
