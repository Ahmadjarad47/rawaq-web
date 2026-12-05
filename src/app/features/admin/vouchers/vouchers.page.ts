import { ChangeDetectionStrategy, Component, computed, inject, signal, viewChild } from '@angular/core';
import { ActivityFacade } from '../../../core/activity.facade';
import { I18n } from '../../../core/i18n/i18n.service';
import { Toast } from '../../../core/toast.service';
import { Voucher, VoucherStatus } from '../../../domain/vouchers/voucher';
import { Shortage } from '../../../domain/vouchers/voucher-rules';
import { MatPaginator } from '@angular/material/paginator';
import { MatSort } from '@angular/material/sort';
import { Alert, Confirm, Empty, FDatePipe, MATERIAL_UI, PageHead, Pill, PillKind, TPipe, tableSource } from '../../../shared/ui';
import { OrdersFacade } from '../orders/orders.facade';
import { StockFacade } from '../stock/stock.facade';
import { VoucherDraft, VoucherForm } from './voucher-form';
import { VoucherSheet } from './voucher-sheet';
import { MESSAGES } from './vouchers.i18n';
import { VouchersFacade } from './vouchers.facade';

type Tab = 'all' | VoucherStatus;

@Component({
  selector: 'app-vouchers-page',
  imports: [...MATERIAL_UI, Alert, PageHead, Empty, Pill, TPipe, FDatePipe, VoucherForm, VoucherSheet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './vouchers.page.html',
})
export default class Page {
  private readonly facade = inject(VouchersFacade);
  private readonly stock = inject(StockFacade);
  private readonly orders = inject(OrdersFacade);
  private readonly confirm = inject(Confirm);
  private readonly toast = inject(Toast);
  private readonly activity = inject(ActivityFacade);
  protected readonly i18n = inject(I18n);
  protected readonly tabs: Tab[] = ['all', 'draft', 'issued', 'cancelled'];

  protected readonly tab = signal<Tab>('all');
  protected readonly editing = signal<Voucher | null>(null);
  protected readonly formOpen = signal(false);
  protected readonly sheet = signal<Voucher | null>(null);
  protected readonly shortages = signal<{ no: string; list: string[] } | null>(null);

  protected readonly all = this.facade.items;
  protected readonly counts = computed(() => {
    const l = this.all();
    return { all: l.length, draft: l.filter((v) => v.status === 'draft').length, issued: l.filter((v) => v.status === 'issued').length, cancelled: l.filter((v) => v.status === 'cancelled').length };
  });
  protected readonly list = computed(() =>
    this.all().filter((v) => this.tab() === 'all' || v.status === this.tab()).slice().sort((a, b) => b.no.localeCompare(a.no)));

  protected readonly cols = ['no', 'order', 'date', 'lines', 'status', 'actions'];
  protected readonly sort = viewChild(MatSort);
  protected readonly pager = viewChild(MatPaginator);
  protected readonly ds = tableSource(this.list, {
    sort: this.sort, paginator: this.pager,
    accessors: { order: (v) => this.orderLabel(v), lines: (v) => v.lines.length, status: (v) => this.i18n.t('vouchers.status.' + v.status) },
  });

  constructor() {
    inject(I18n).add(MESSAGES);
    void this.facade.load(); void this.stock.load(); void this.orders.load();
  }

  protected kind(s: VoucherStatus): PillKind { return s === 'issued' ? 'ok' : s === 'draft' ? 'warn' : 'bad'; }
  protected orderLabel(v: Voucher): string {
    const o = this.orders.byId(v.orderId);
    return o ? `${o.id} — ${o.site}` : v.orderId ?? '—';
  }
  protected openNew(): void { this.editing.set(null); this.formOpen.set(true); }
  protected openEdit(v: Voucher): void { this.editing.set(v); this.formOpen.set(true); }

  protected async onSaved(d: VoucherDraft): Promise<void> {
    await this.facade.save(d.voucher);
    this.formOpen.set(false);
    if (d.issue) await this.issue(d.voucher);
    else this.toast.show(this.i18n.t('common.saved'));
  }
  protected async issue(v: Voucher): Promise<void> {
    this.shortages.set(null);
    const r = await this.facade.issue(v, this.i18n.t('vouchers.warehouse'));
    if (!r.ok) { this.showShort(v.no, r.shortages); return; }
    this.toast.show(this.i18n.t('vouchers.issuedOk', { no: v.no }));
    void this.activity.log('stock', `سند صرف ${v.no} (مصروف)`, `Issue voucher ${v.no} (issued)`);
  }
  protected async cancelVoucher(v: Voucher): Promise<void> {
    const key = v.status === 'issued' ? 'vouchers.confirmCancelIssued' : 'vouchers.confirmCancel';
    if (!(await this.confirm.ask(this.i18n.t(key, { no: v.no })))) return;
    await this.facade.cancel(v);
    this.toast.show(this.i18n.t('vouchers.cancelledOk', { no: v.no }));
  }
  protected async remove(v: Voucher): Promise<void> {
    if (!(await this.confirm.ask(this.i18n.t('vouchers.confirmDelete', { no: v.no })))) return;
    await this.facade.remove(v.id);
    this.toast.show(this.i18n.t('common.deleted'));
  }
  private showShort(no: string, sh: Shortage[]): void {
    this.shortages.set({
      no,
      list: sh.map((s) => this.i18n.t('vouchers.shortLine', { name: this.stock.byId(s.itemId)?.name ?? s.itemId, need: s.need, have: s.have, short: s.short })),
    });
  }
}
