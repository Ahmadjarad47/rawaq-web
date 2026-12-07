import { permChecker } from '../../../core/auth/can';
import { ChangeDetectionStrategy, Component, computed, inject, signal, viewChild } from '@angular/core';
import { MatPaginator, PageEvent } from '@angular/material/paginator';
import { MatSort } from '@angular/material/sort';
import { Empty, FDatePipe, MATERIAL_UI, PageHead, Pill, PillKind, TPipe, tableSource } from '../../../shared/ui';
import { I18n } from '../../../core/i18n/i18n.service';
import { Toast } from '../../../core/toast.service';
import { ActivityFacade } from '../../../core/activity.facade';
import { OrdersFacade } from '../orders/orders.facade';
import { CustomersFacade } from '../customers/customers.facade';
import { ProductsFacade } from '../catalog/products.facade';
import { DATA_MODE } from '../../../data/data.config';
import { isOpsConflict } from '../../../data/http/operations.errors';
import { Order, doorCount, isActive, orderNo } from '../../../domain/orders/order';
import { DoorType } from '../../../domain/catalog/product';
import { ChecklistItem, Inspection, Outcome, QualityQueueRow, rejectCount } from '../../../domain/quality/quality';
import { QualityFacade } from './quality.facade';
import { MESSAGES, logText } from './quality.i18n';
import { InspectModal } from './inspect-modal';
import { Door3dRequest, mainItem, orderItemSpec } from '../shared/door-3d.helpers';

const HTTP = DATA_MODE === 'http';

@Component({
  selector: 'app-quality-page',
  imports: [...MATERIAL_UI, PageHead, TPipe, Empty, Pill, FDatePipe, InspectModal],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './quality.page.html',
  styleUrl: './quality.page.scss',
})
export default class Page {
  private readonly i18n = inject(I18n);
  private readonly toast = inject(Toast);
  private readonly activity = inject(ActivityFacade);
  private readonly orders = inject(OrdersFacade);
  private readonly customers = inject(CustomersFacade);
  private readonly products = inject(ProductsFacade);
  protected readonly q = inject(QualityFacade);
  protected readonly can = permChecker();
  /** the queue row being inspected + (http) the checklist the server built for it */
  protected readonly inspecting = signal<{ row: QualityQueueRow; checklist: ChecklistItem[] | null } | null>(null);
  protected readonly saving = signal(false);

  /** http: the server's waiting list (stage 2 by due date, with reject counts); mock: derived from the orders */
  protected readonly waiting = computed<QualityQueueRow[]>(() => {
    if (HTTP) return this.q.queue();
    return this.orders.items().filter((o) => isActive(o) && o.stage === 2).sort((a, b) => a.dueDate.localeCompare(b.dueDate))
      .map((o) => ({ orderId: o.id, orderNo: orderNo(o), customerName: this.customer(o), doors: doorCount(o), dueDate: o.dueDate, rejects: rejectCount(this.q.items(), o.id) }));
  });
  private readonly inspectedOrder = computed(() => this.orders.byId(this.inspecting()?.row.orderId));
  protected readonly doorTypes = computed<DoorType[]>(() => {
    const o = this.inspectedOrder();
    if (!o) return [];
    const types = o.items.map((i) => this.products.byId(i.productId)?.type).filter((t): t is DoorType => !!t);
    return types.length ? types : ['PVC'];
  });
  /** main door of the order being inspected (biggest item) */
  protected readonly door = computed<Door3dRequest | null>(() => {
    const o = this.inspectedOrder();
    const m = o && mainItem(o, (id) => this.products.byId(id));
    if (!o || !m) return null;
    return { spec: orderItemSpec(m.item, m.product), heading: this.i18n.pick(m.product.name, m.product.nameEn), subtitle: `${orderNo(o)} · ${this.customer(o)}`, colors: m.product.colors };
  });
  protected readonly topDefects = computed(() => this.q.defects().slice(0, 7));

  protected readonly waitCols = ['order', 'customer', 'doors', 'due', 'rejects', 'actions'];
  protected readonly histCols = ['date', 'order', 'inspector', 'defects', 'result'];
  private readonly wSort = viewChild('wSort', { read: MatSort });
  private readonly wPager = viewChild('wPager', { read: MatPaginator });
  protected readonly waitDs = tableSource(this.waiting, {
    sort: this.wSort, paginator: this.wPager,
    accessors: { order: (r) => r.orderNo, customer: (r) => r.customerName, doors: (r) => r.doors, due: (r) => r.dueDate, rejects: (r) => r.rejects },
  });
  /** the history is SERVER paged (see QualityFacade.historyPager): rows = the current page, `total` = every inspection, no cap */
  protected readonly pager = this.q.historyPager;

  constructor() {
    inject(I18n).add(MESSAGES);
    void this.orders.load(); void this.customers.load(); void this.products.load(); void this.q.load(); void this.q.refreshQueue(); void this.q.refreshReport();
  }
  private customer(o: Order): string { return o.customerName ?? this.customers.byId(o.customerId)?.name ?? '—'; }
  /** the human order number of an inspection row (server rows carry it; mock rows use the order id) */
  protected onPage(e: PageEvent): void { void this.pager.setPage(e.pageIndex, e.pageSize); }
  protected histOrder(i: Inspection): string { return i.orderNo ?? (this.orders.byId(i.orderId) ? orderNo(this.orders.byId(i.orderId)!) : i.orderId); }
  protected kind(o: Outcome): PillKind { return o === 'pass' ? 'ok' : o === 'rework' ? 'warn' : 'bad'; }
  protected itemLabel(it: { ar: string; en: string }): string { return this.i18n.pick(it.ar, it.en); }

  /** http: reads the order's checklist first (the modal opens with it); mock: the modal derives it from the door types */
  protected async inspect(row: QualityQueueRow): Promise<void> {
    let checklist: ChecklistItem[] | null = null;
    void this.orders.ensure([row.orderId]); // http: the order's lines/types for the 3D view and the checklist (targeted GET /orders/{id})
    try { checklist = await this.q.checklist(row.orderId); } catch (e) { this.toast.show(this.q.errorText(e)); return; }
    this.inspecting.set({ row, checklist });
  }
  protected async record(insp: Inspection): Promise<void> {
    if (this.saving()) return;
    this.saving.set(true);
    const no = this.inspecting()?.row.orderNo ?? insp.orderId;
    try { await this.q.record(insp); } catch (e) {
      this.toast.show(this.q.errorText(e));
      if (isOpsConflict(e)) this.inspecting.set(null); // the order left the quality stage (or is gone): the lists were reloaded
      return;
    } finally { this.saving.set(false); }
    const k = 'quality.outcome.' + insp.outcome;
    await this.activity.log('quality', logText('quality.log', { id: no, o: MESSAGES.ar[k] })[0], logText('quality.log', { id: no, o: MESSAGES.en[k] })[1]);
    this.inspecting.set(null);
    this.toast.show(this.i18n.t('quality.saved', { o: this.i18n.t('quality.outcome.' + insp.outcome) }));
  }
}
