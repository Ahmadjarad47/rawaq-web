import { ChangeDetectionStrategy, Component, computed, inject, signal, viewChild } from '@angular/core';
import { MatPaginator } from '@angular/material/paginator';
import { MatSort } from '@angular/material/sort';
import { I18n } from '../../../core/i18n/i18n.service';
import { Toast } from '../../../core/toast.service';
import { ActivityFacade } from '../../../core/activity.facade';
import { ApiError } from '../../../data/http/api-client';
import { Confirm, Empty, KwdPipe, FDatePipe, MATERIAL_UI, PageHead, Pill, PillKind, TPipe, tableSource } from '../../../shared/ui';
import { PO_STATUSES, PoStatus, PurchaseOrder, Shortage, mergeShortages, nextPoId, poLineCount, poNo, poTotal, reorderQty, suggestPurchaseOrders, suppliersOf } from '../../../domain/purchasing/purchase-order';
import { today, addDays, newId } from '../../../domain/shared/dates';
import { DATA_MODE } from '../../../data/data.config';
import { StockFacade } from '../stock/stock.facade';
import { OrdersFacade } from '../orders/orders.facade';
import { BomFacade } from '../bom/bom.facade';
import { PurchasingFacade } from './purchasing.facade';
import { MESSAGES } from './purchasing.i18n';
import { PoEditor } from './po-editor';
import { permChecker } from '../../../core/auth/can';
import { onQueryParam } from '../shared/deep-link';

const HTTP = DATA_MODE === 'http';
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
  protected readonly can = permChecker();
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
  protected readonly poNo = poNo;
  protected readonly lineCount = poLineCount;

  protected readonly list = computed(() => this.pos.sorted().filter((p) => this.tab() === 'all' || p.status === this.tab()));
  protected readonly openCount = this.pos.openCount;
  protected readonly draftCount = computed(() => this.pos.items().filter((p) => p.status === 'draft').length);
  protected readonly openValue = this.pos.openValue;
  protected readonly supplierCount = computed(() => suppliersOf(this.stock.items()).length);

  protected readonly cols = ['id', 'supplier', 'date', 'expected', 'lines', 'total', 'status', 'actions'];
  private readonly sort = viewChild(MatSort);
  private readonly pager = viewChild(MatPaginator);
  protected readonly ds = tableSource(this.list, {
    sort: this.sort, paginator: this.pager,
    accessors: { supplier: (p) => this.supplier(p), expected: (p) => p.expectedDate, lines: (p) => poLineCount(p), total: (p) => poTotal(p) },
  });

  constructor() {
    inject(I18n).add(MESSAGES);
    // stock and BOMs need stock.view / bom.view on the API: a role without them (accountant) would get 403 on each visit
    void this.pos.load(); void this.orders.load();
    if (this.can('stock.view')) void this.stock.load();
    if (this.can('bom.view')) void this.boms.load();
    // part 14: `?open={id}` (the command palette) opens that purchase order in its editor
    onQueryParam('open', async (id) => {
      await this.pos.load();
      const p = this.pos.byId(id);
      if (p) { this.tab.set('all'); await this.openPo(p); }
    });
  }

  protected count(t: Tab): number { return t === 'all' ? this.pos.count() : this.pos.items().filter((p) => p.status === t).length; }
  protected kind(s: PoStatus): PillKind { return KIND[s]; }
  protected supplier(p: PurchaseOrder): string { return p.supplier || this.i18n.t('purchasing.noSupplier'); }

  protected newPo(): void {
    const d = today();
    // http: the server numbers a new draft (PO-NNNN) on save; the temporary id only tells the editor it is new
    this.editing.set({ id: HTTP ? newId('po') : nextPoId(this.pos.items()), supplier: '', date: d, expectedDate: addDays(d, 7), lines: [], status: 'draft' });
  }
  /** http: the editor needs the lines (a list row has none) */
  protected async openPo(p: PurchaseOrder): Promise<void> {
    try { this.editing.set((await this.pos.openDetail(p.id)) ?? p); } catch (e) { this.toast.show(this.pos.errorText(e)); }
  }
  protected async onSaved(po: PurchaseOrder): Promise<void> {
    try { await this.pos.save(po); } catch (e) { this.toast.show(this.pos.errorText(e)); return; }
    this.editing.set(null);
    this.toast.show(this.i18n.t('common.saved'));
  }

  protected async suggest(): Promise<void> {
    if (HTTP) {
      // ONE command: the server recomputes the suggestions (low stock, optionally the open orders' BOM shortfall, minus what is on order) and creates a draft per supplier
      let made;
      try { made = await this.pos.applySuggestions(this.includeBom()); } catch (e) {
        this.toast.show(ApiError.from(e).code === 'PurchaseOrder.NothingToSuggest' ? this.i18n.t('purchasing.nothing') : this.pos.errorText(e));
        return;
      }
      this.toast.show(this.i18n.t('purchasing.suggested', { n: made.length }));
      this.tab.set('draft');
      return;
    }
    const lists: Shortage[][] = [this.stock.alerts().map((k) => ({ itemId: k.id, qty: reorderQty(k) }))];
    if (this.includeBom()) {
      const demand = this.orders.active().flatMap((o) => o.items.map((i) => ({ productId: i.productId, qty: i.qty, color: i.color })));
      lists.push(this.boms.requirements(demand).filter((r) => r.shortage > 0).map((r) => ({ itemId: r.itemId, qty: r.shortage })));
    }
    const drafts = suggestPurchaseOrders(mergeShortages(...lists), this.stock.items(), this.pos.items(), today());
    if (!drafts.length) { this.toast.show(this.i18n.t('purchasing.nothing')); return; }
    for (const d of drafts) await this.pos.save(d);
    this.toast.show(this.i18n.t('purchasing.suggested', { n: drafts.length }));
    this.tab.set('draft');
  }

  protected async send(po: PurchaseOrder): Promise<void> {
    if (!po.supplier.trim() || !poLineCount(po)) { this.toast.show(this.i18n.t('purchasing.err.supplierSend')); await this.openPo(po); return; }
    try { await this.pos.send(po); } catch (e) { this.toast.show(this.pos.errorText(e)); return; }
    this.toast.show(this.i18n.t('purchasing.sent'));
  }
  protected async receive(po: PurchaseOrder): Promise<void> {
    const no = poNo(po);
    if (!(await this.confirm.ask(this.i18n.t('purchasing.receiveConfirm', { id: no })))) return;
    try { await this.pos.receive(po); } catch (e) { this.toast.show(this.pos.errorText(e)); return; }
    await this.activity.log('stock', `استلام أمر الشراء ${no}`, `Purchase order ${no} received`);
    this.toast.show(this.i18n.t('purchasing.received', { id: no }));
  }
  protected async cancel(po: PurchaseOrder): Promise<void> {
    if (!(await this.confirm.ask(this.i18n.t('purchasing.cancelConfirm', { id: poNo(po) })))) return;
    try { await this.pos.cancel(po); } catch (e) { this.toast.show(this.pos.errorText(e)); return; }
    this.toast.show(this.i18n.t('purchasing.cancelled'));
  }
  protected async remove(po: PurchaseOrder): Promise<void> {
    if (!(await this.confirm.ask(this.i18n.t('purchasing.deleteConfirm', { id: poNo(po) })))) return;
    try { await this.pos.remove(po.id); } catch (e) { this.toast.show(this.pos.errorText(e)); return; }
    this.toast.show(this.i18n.t('common.deleted'));
  }
}
