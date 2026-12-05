import { ChangeDetectionStrategy, Component, computed, inject, signal, viewChild } from '@angular/core';
import { MatPaginator } from '@angular/material/paginator';
import { MatSort } from '@angular/material/sort';
import { I18n } from '../../../core/i18n/i18n.service';
import { Toast } from '../../../core/toast.service';
import { ActivityFacade } from '../../../core/activity.facade';
import { Confirm, Empty, KwdPipe, FDatePipe, MATERIAL_UI, PageHead, Pill, PillKind, TPipe, tableSource } from '../../../shared/ui';
import { PO_STATUSES, PoStatus, PurchaseOrder, Shortage, mergeShortages, nextPoId, poTotal, reorderQty, suggestPurchaseOrders, suppliersOf } from '../../../domain/purchasing/purchase-order';
import { today, addDays } from '../../../domain/shared/dates';
import { StockFacade } from '../stock/stock.facade';
import { OrdersFacade } from '../orders/orders.facade';
import { BomFacade } from '../bom/bom.facade';
import { PurchasingFacade } from './purchasing.facade';
import { MESSAGES } from './purchasing.i18n';
import { PoEditor } from './po-editor';

type Tab = 'all' | PoStatus;
const KIND: Record<PoStatus, PillKind> = { draft: 'neutral', sent: 'info', received: 'ok', cancelled: 'bad' };

@Component({
  selector: 'app-purchasing-page',
  imports: [...MATERIAL_UI, Empty, FDatePipe, KwdPipe, PageHead, Pill, PoEditor, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './purchasing.page.html',
  styleUrl: './purchasing.page.scss',
})
export default class Page {
  private readonly pos = inject(PurchasingFacade);
  private readonly stock = inject(StockFacade);
  private readonly orders = inject(OrdersFacade);
  private readonly boms = inject(BomFacade);
  private readonly activity = inject(ActivityFacade);
  private readonly toast = inject(Toast);
  private readonly confirm = inject(Confirm);
  private readonly i18n = inject(I18n);

  protected readonly tabs: Tab[] = ['all', ...PO_STATUSES];
  protected readonly tab = signal<Tab>('all');
  protected readonly includeBom = signal(false);
  protected readonly editing = signal<PurchaseOrder | null>(null);
  protected readonly poTotal = poTotal;

  protected readonly list = computed(() => this.pos.sorted().filter((p) => this.tab() === 'all' || p.status === this.tab()));
  protected readonly openCount = computed(() => this.pos.items().filter((p) => p.status === 'draft' || p.status === 'sent').length);
  protected readonly draftCount = computed(() => this.pos.items().filter((p) => p.status === 'draft').length);
  protected readonly openValue = this.pos.openValue;
  protected readonly supplierCount = computed(() => suppliersOf(this.stock.items()).length);

  protected readonly cols = ['id', 'supplier', 'date', 'expected', 'lines', 'total', 'status', 'actions'];
  private readonly sort = viewChild(MatSort);
  private readonly pager = viewChild(MatPaginator);
  protected readonly ds = tableSource(this.list, {
    sort: this.sort, paginator: this.pager,
    accessors: { supplier: (p) => this.supplier(p), expected: (p) => p.expectedDate, lines: (p) => p.lines.length, total: (p) => poTotal(p) },
  });

  constructor() {
    inject(I18n).add(MESSAGES);
    for (const f of [this.pos, this.stock, this.orders, this.boms]) void f.load();
  }

  protected count(t: Tab): number { return t === 'all' ? this.pos.count() : this.pos.items().filter((p) => p.status === t).length; }
  protected kind(s: PoStatus): PillKind { return KIND[s]; }
  protected supplier(p: PurchaseOrder): string { return p.supplier || this.i18n.t('purchasing.noSupplier'); }

  protected newPo(): void {
    const d = today();
    this.editing.set({ id: nextPoId(this.pos.items()), supplier: '', date: d, expectedDate: addDays(d, 7), lines: [], status: 'draft' });
  }
  protected async onSaved(po: PurchaseOrder): Promise<void> {
    await this.pos.save(po);
    this.editing.set(null);
    this.toast.show(this.i18n.t('common.saved'));
  }

  protected async suggest(): Promise<void> {
    const lists: Shortage[][] = [this.stock.alerts().map((k) => ({ itemId: k.id, qty: reorderQty(k) }))];
    if (this.includeBom()) {
      const demand = this.orders.active().flatMap((o) => o.items.map((i) => ({ productId: i.productId, qty: i.qty })));
      lists.push(this.boms.requirements(demand).filter((r) => r.shortage > 0).map((r) => ({ itemId: r.itemId, qty: r.shortage })));
    }
    const drafts = suggestPurchaseOrders(mergeShortages(...lists), this.stock.items(), this.pos.items(), today());
    if (!drafts.length) { this.toast.show(this.i18n.t('purchasing.nothing')); return; }
    for (const d of drafts) await this.pos.save(d);
    this.toast.show(this.i18n.t('purchasing.suggested', { n: drafts.length }));
    this.tab.set('draft');
  }

  protected async send(po: PurchaseOrder): Promise<void> {
    if (!po.supplier.trim() || !po.lines.length) { this.toast.show(this.i18n.t('purchasing.err.supplierSend')); this.editing.set(po); return; }
    await this.pos.setStatus(po, 'sent');
    this.toast.show(this.i18n.t('purchasing.sent'));
  }
  protected async receive(po: PurchaseOrder): Promise<void> {
    if (!(await this.confirm.ask(this.i18n.t('purchasing.receiveConfirm', { id: po.id })))) return;
    await this.pos.receive(po);
    await this.activity.log('stock', `استلام أمر الشراء ${po.id}`, `Purchase order ${po.id} received`);
    this.toast.show(this.i18n.t('purchasing.received', { id: po.id }));
  }
  protected async cancel(po: PurchaseOrder): Promise<void> {
    if (!(await this.confirm.ask(this.i18n.t('purchasing.cancelConfirm', { id: po.id })))) return;
    await this.pos.setStatus(po, 'cancelled');
    this.toast.show(this.i18n.t('purchasing.cancelled'));
  }
  protected async remove(po: PurchaseOrder): Promise<void> {
    if (!(await this.confirm.ask(this.i18n.t('purchasing.deleteConfirm', { id: po.id })))) return;
    await this.pos.remove(po.id);
    this.toast.show(this.i18n.t('common.deleted'));
  }
}
