import { ChangeDetectionStrategy, Component, computed, inject, signal, viewChild } from '@angular/core';
import { MatPaginator } from '@angular/material/paginator';
import { MatSort } from '@angular/material/sort';
import { Empty, FDatePipe, MATERIAL_UI, PageHead, Pill, PillKind, TPipe, tableSource } from '../../../shared/ui';
import { I18n } from '../../../core/i18n/i18n.service';
import { Toast } from '../../../core/toast.service';
import { ActivityFacade } from '../../../core/activity.facade';
import { OrdersFacade } from '../orders/orders.facade';
import { CustomersFacade } from '../customers/customers.facade';
import { ProductsFacade } from '../catalog/products.facade';
import { Order, doorCount, isActive, withStage } from '../../../domain/orders/order';
import { DoorType } from '../../../domain/catalog/product';
import { Inspection, Outcome, rejectCount, stageAfter } from '../../../domain/quality/quality';
import { QualityFacade } from './quality.facade';
import { MESSAGES, logText } from './quality.i18n';
import { InspectModal } from './inspect-modal';
import { Door3dRequest, mainItem, orderItemSpec } from '../shared/door-3d.helpers';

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
  protected readonly inspecting = signal<Order | null>(null);

  protected readonly waiting = computed(() =>
    this.orders.items().filter((o) => isActive(o) && o.stage === 2).sort((a, b) => a.dueDate.localeCompare(b.dueDate)));
  protected readonly doorTypes = computed<DoorType[]>(() => {
    const o = this.inspecting();
    if (!o) return [];
    const types = o.items.map((i) => this.products.byId(i.productId)?.type).filter((t): t is DoorType => !!t);
    return types.length ? types : ['PVC'];
  });
  /** main door of the order being inspected (biggest item) */
  protected readonly door = computed<Door3dRequest | null>(() => {
    const o = this.inspecting();
    const m = o && mainItem(o, (id) => this.products.byId(id));
    if (!o || !m) return null;
    return { spec: orderItemSpec(m.item, m.product), heading: this.i18n.pick(m.product.name, m.product.nameEn), subtitle: `${o.id} · ${this.customer(o)}`, colors: m.product.colors };
  });
  protected readonly topDefects = computed(() => this.q.defects().slice(0, 7));

  protected readonly waitCols = ['order', 'customer', 'doors', 'due', 'rejects', 'actions'];
  protected readonly histCols = ['date', 'order', 'inspector', 'defects', 'result'];
  private readonly wSort = viewChild('wSort', { read: MatSort });
  private readonly wPager = viewChild('wPager', { read: MatPaginator });
  private readonly hSort = viewChild('hSort', { read: MatSort });
  private readonly hPager = viewChild('hPager', { read: MatPaginator });
  protected readonly waitDs = tableSource(this.waiting, {
    sort: this.wSort, paginator: this.wPager,
    accessors: { order: (o) => o.id, customer: (o) => this.customer(o), doors: (o) => this.doors(o), due: (o) => o.dueDate, rejects: (o) => this.rejects(o.id) },
  });
  protected readonly histDs = tableSource(this.q.history, {
    sort: this.hSort, paginator: this.hPager,
    accessors: { order: (i) => i.orderId, defects: (i) => i.defectsCount, result: (i) => i.outcome },
  });

  constructor() {
    inject(I18n).add(MESSAGES);
    void this.orders.load(); void this.customers.load(); void this.products.load(); void this.q.load();
  }
  protected customer(o: Order): string { return this.customers.byId(o.customerId)?.name ?? '—'; }
  protected doors(o: Order): number { return doorCount(o); }
  protected rejects(orderId: string): number { return rejectCount(this.q.items(), orderId); }
  protected kind(o: Outcome): PillKind { return o === 'pass' ? 'ok' : o === 'rework' ? 'warn' : 'bad'; }
  protected itemLabel(it: { ar: string; en: string }): string { return this.i18n.pick(it.ar, it.en); }

  protected async record(insp: Inspection): Promise<void> {
    const o = this.orders.byId(insp.orderId);
    await this.q.save(insp);
    if (o) await this.orders.save(withStage(o, stageAfter(insp.outcome)));
    const k = 'quality.outcome.' + insp.outcome;
    await this.activity.log('quality', logText('quality.log', { id: insp.orderId, o: MESSAGES.ar[k] })[0], logText('quality.log', { id: insp.orderId, o: MESSAGES.en[k] })[1]);
    this.inspecting.set(null);
    this.toast.show(this.i18n.t('quality.saved', { o: this.i18n.t('quality.outcome.' + insp.outcome) }));
  }
}
