import { ChangeDetectionStrategy, Component, computed, inject, signal, viewChild } from '@angular/core';
import { ActivityFacade } from '../../../core/activity.facade';
import { I18n } from '../../../core/i18n/i18n.service';
import { Toast } from '../../../core/toast.service';
import { DATA_MODE } from '../../../data/data.config';
import { Voucher, VoucherStatus } from '../../../domain/vouchers/voucher';
import { Shortage, voucherLineCount } from '../../../domain/vouchers/voucher-rules';
import { orderNo } from '../../../domain/orders/order';
import { MatPaginator } from '@angular/material/paginator';
import { MatSort } from '@angular/material/sort';
import { Alert, Confirm, Empty, FDatePipe, MATERIAL_UI, PageHead, Pill, PillKind, TPipe, tableSource } from '../../../shared/ui';
import { OrdersFacade } from '../orders/orders.facade';
import { StockFacade } from '../stock/stock.facade';
import { VoucherDraft, VoucherForm } from './voucher-form';
import { VoucherSheet } from './voucher-sheet';
import { MESSAGES } from './vouchers.i18n';
import { VouchersFacade } from './vouchers.facade';
import { permChecker } from '../../../core/auth/can';
import { onQueryParam } from '../shared/deep-link';

type Tab = 'all' | VoucherStatus;

@Component({
  selector: 'app-vouchers-page',
  imports: [...MATERIAL_UI, Alert, PageHead, Empty, Pill, TPipe, FDatePipe, VoucherForm, VoucherSheet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './vouchers.page.html',
})
export default class Page {
  protected readonly can = permChecker();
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
  protected readonly lineCount = voucherLineCount;
  /** http: the server's short list of a refused save+issue, shown inside the open form */
  protected readonly formShort = signal<string[]>([]);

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
    accessors: { order: (v) => this.orderLabel(v), lines: (v) => voucherLineCount(v), status: (v) => this.i18n.t('vouchers.status.' + v.status) },
  });

  constructor() {
    inject(I18n).add(MESSAGES);
    void this.facade.load(); if (this.can('stock.view')) void this.stock.load(); void this.orders.load();
    // part 14: `?open={id}` (the command palette) shows that voucher's sheet (read from the server when it is not in the list)
    onQueryParam('open', async (id) => {
      await this.facade.load();
      let v = this.facade.byId(id);
      if (!v) { try { v = await this.facade.openDetail(id); } catch { v = undefined; } }
      if (v) { this.tab.set('all'); await this.openSheet(v); }
    });
  }

  protected kind(s: VoucherStatus): PillKind { return s === 'issued' ? 'ok' : s === 'draft' ? 'warn' : 'bad'; }
  protected orderLabel(v: Voucher): string {
    const o = this.orders.byId(v.orderId);
    return o ? `${orderNo(o)} — ${o.site}` : v.orderNo ?? v.orderId ?? '—';
  }
  protected openNew(): void { this.editing.set(null); this.formShort.set([]); this.formOpen.set(true); }
  /** http: the form/sheet need the lines (the list rows have none): read the detail first */
  private async withDetail(v: Voucher): Promise<Voucher | undefined> {
    try { return (await this.facade.openDetail(v.id)) ?? v; } catch (e) { this.toast.show(this.facade.errorText(e)); return undefined; }
  }
  protected async openEdit(v: Voucher): Promise<void> {
    const full = await this.withDetail(v);
    if (!full) return;
    this.editing.set(full); this.formShort.set([]); this.formOpen.set(true);
  }
  protected async openSheet(v: Voucher): Promise<void> {
    const full = await this.withDetail(v);
    if (full) this.sheet.set(full);
  }

  /** a new voucher is ONE call (`issueNow` saves and issues atomically); an existing draft is updated, then issued */
  protected async onSaved(d: VoucherDraft): Promise<void> {
    this.shortages.set(null); this.formShort.set([]);
    const by = this.i18n.t('vouchers.warehouse');
    const isNew = !this.facade.byId(d.voucher.id);
    let r;
    try {
      if (isNew) r = await this.facade.create(d.voucher, d.issue, by);
      else { const saved = await this.facade.update(d.voucher); r = d.issue ? await this.facade.issue(saved, by) : { ok: true as const, voucher: saved }; }
    } catch (e) { this.toast.show(this.facade.errorText(e)); return; }
    if (!r.ok) {
      // http: nothing was saved by an atomic create+issue: keep the form open with the server's short list; mock: the draft was saved
      if (isNew && DATA_MODE === 'http') { this.formShort.set(this.shortList(r.shortages)); return; }
      this.formOpen.set(false); this.showShort(d.voucher.no, r.shortages); return;
    }
    this.formOpen.set(false);
    if (d.issue) this.issuedToast(r.voucher);
    else this.toast.show(this.i18n.t('common.saved'));
  }
  protected async issue(v: Voucher): Promise<void> {
    this.shortages.set(null);
    let r;
    try { r = await this.facade.issue(v, this.i18n.t('vouchers.warehouse')); } catch (e) { this.toast.show(this.facade.errorText(e)); return; }
    if (!r.ok) { this.showShort(v.no, r.shortages); return; }
    this.issuedToast(r.voucher);
  }
  private issuedToast(v: Voucher): void {
    this.toast.show(this.i18n.t('vouchers.issuedOk', { no: v.no }));
    void this.activity.log('stock', `سند صرف ${v.no} (مصروف)`, `Issue voucher ${v.no} (issued)`);
  }
  protected async cancelVoucher(v: Voucher): Promise<void> {
    const key = v.status === 'issued' ? 'vouchers.confirmCancelIssued' : 'vouchers.confirmCancel';
    if (!(await this.confirm.ask(this.i18n.t(key, { no: v.no })))) return;
    try { await this.facade.cancel(v); } catch (e) { this.toast.show(this.facade.errorText(e)); return; }
    this.toast.show(this.i18n.t('vouchers.cancelledOk', { no: v.no }));
  }
  protected async remove(v: Voucher): Promise<void> {
    if (!(await this.confirm.ask(this.i18n.t('vouchers.confirmDelete', { no: v.no })))) return;
    try { await this.facade.remove(v.id); } catch (e) { this.toast.show(this.facade.errorText(e)); return; }
    this.toast.show(this.i18n.t('common.deleted'));
  }
  private shortList(sh: (Shortage & { itemName?: string })[]): string[] {
    return sh.map((s) => this.i18n.t('vouchers.shortLine', { name: s.itemName || this.stock.byId(s.itemId)?.name || s.itemId, need: s.need, have: s.have, short: s.short }));
  }
  private showShort(no: string, sh: (Shortage & { itemName?: string })[]): void { this.shortages.set({ no, list: this.shortList(sh) }); }
}
