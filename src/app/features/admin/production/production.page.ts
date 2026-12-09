import { ChangeDetectionStrategy, Component, computed, inject, signal, viewChild } from '@angular/core';
import { MatPaginator } from '@angular/material/paginator';
import { MatSort } from '@angular/material/sort';
import { Alert, Confirm, Empty, FDatePipe, MATERIAL_UI, PageHead, Pill, TPipe, tableSource } from '../../../shared/ui';
import { I18n } from '../../../core/i18n/i18n.service';
import { Toast } from '../../../core/toast.service';
import { ActivityFacade } from '../../../core/activity.facade';
import { DATA_MODE } from '../../../data/data.config';
import { OrdersFacade } from '../orders/orders.facade';
import { CustomersFacade } from '../customers/customers.facade';
import { orderNo } from '../../../domain/orders/order';
import { STATION_KINDS, Station, queueEta, stationLoad, workDays } from '../../../domain/production/production';
import { newId, today } from '../../../domain/shared/dates';
import { LOAD_DAYS, ProductionFacade } from './production.facade';
import { MESSAGES, logText } from './production.i18n';
import { StationEditor } from './station-editor';
import { permChecker } from '../../../core/auth/can';

const HTTP = DATA_MODE === 'http';

@Component({
  selector: 'app-production-page',
  imports: [...MATERIAL_UI, Alert, PageHead, TPipe, Empty, Pill, FDatePipe, StationEditor],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './production.page.html',
  styleUrl: './production.page.scss',
})
export default class Page {
  protected readonly can = permChecker();
  private readonly i18n = inject(I18n);
  private readonly toast = inject(Toast);
  private readonly confirm = inject(Confirm);
  private readonly activity = inject(ActivityFacade);
  private readonly orders = inject(OrdersFacade);
  private readonly customers = inject(CustomersFacade);
  protected readonly prod = inject(ProductionFacade);
  protected readonly editing = signal<Station | null>(null);

  // http: the load grid and the queue are the server's computation (working days from the settings); mock: the domain functions over the orders
  protected readonly days = computed(() => (HTTP ? (this.prod.plan()?.days ?? []) : workDays(today(), LOAD_DAYS)));
  protected readonly load = computed(() => (HTTP ? (this.prod.plan()?.load ?? []) : stationLoad(this.orders.items(), this.prod.stations(), this.days(), today())));
  protected readonly queue = computed(() => (HTTP ? (this.prod.plan()?.queue ?? []) : queueEta(this.orders.items(), this.prod.items(), today())));
  protected readonly doors = computed(() => this.queue().reduce((s, r) => s + r.doors, 0));
  protected readonly overDays = computed(() => {
    const set = new Set<string>();
    for (const l of this.load()) for (const d of l.days) if (d.over) set.add(d.date);
    return set.size;
  });

  protected readonly boardCols = computed(() => ['station', ...this.days()]);
  protected readonly cols = ['order', 'customer', 'doors', 'due', 'eta', 'progress', 'actions'];
  protected readonly sort = viewChild(MatSort);
  protected readonly pager = viewChild(MatPaginator);
  protected readonly ds = tableSource(this.queue, {
    sort: this.sort, paginator: this.pager,
    accessors: { order: (r) => this.orderLabel(r.orderId, r.orderNo), customer: (r) => this.customer(r.orderId, r.customerName), due: (r) => r.dueDate, eta: (r) => r.etaDate },
  });

  constructor() {
    inject(I18n).add(MESSAGES);
    void this.orders.load(); void this.customers.load(); void this.prod.load(); void this.prod.refreshPlan();
  }
  protected dayLabel(iso: string): string { return this.i18n.date(iso, { weekday: 'short', day: '2-digit', month: 'numeric' }); }
  /** the human order number (`ORD-…`), never the id */
  protected orderLabel(orderId: string, no?: string): string { const o = this.orders.byId(orderId); return no ?? (o ? orderNo(o) : orderId); }
  protected customer(orderId: string, name?: string): string {
    if (name) return name;
    const o = this.orders.byId(orderId);
    const c = this.customers.byId(o?.customerId);
    return c?.name ?? '—';
  }
  protected stationName(s: Station): string { return this.i18n.pick(s.name, s.nameEn); }

  protected async start(orderId: string): Promise<void> {
    await this.orders.ensure([orderId]); // http: the row may come from outside the loaded working set
    const o = this.orders.byId(orderId);
    if (!o || o.stage !== 0) return;
    try { await this.orders.setStage(o, 1); } catch (e) { this.toast.show(this.orders.errorText(e)); void this.prod.refreshPlan(); return; }
    const no = orderNo(o);
    await this.activity.log('stage', ...logText('production.log.start', { id: no }));
    this.toast.show(this.i18n.t('production.started', { id: no }));
    void this.prod.refreshPlan();
  }
  protected newStation(): void {
    this.editing.set({ id: newId('st'), name: '', kind: STATION_KINDS[0], doorsPerDay: 10, active: true });
  }
  protected async saveStation(s: Station): Promise<void> {
    try { await this.prod.saveStation(s); } catch (e) { this.toast.show(this.prod.errorText(e)); if (!this.prod.byId(s.id)) this.editing.set(null); return; }
    this.editing.set(null);
    await this.activity.log('production', ...logText('production.log.cap', { name: this.i18n.pick(s.name, s.nameEn), n: s.doorsPerDay }));
    this.toast.show(this.i18n.t('common.saved'));
  }
  protected async removeStation(s: Station): Promise<void> {
    if (!(await this.confirm.ask(this.i18n.t('production.confirmDelete')))) return;
    try { await this.prod.removeStation(s); } catch (e) { this.toast.show(this.prod.errorText(e)); return; }
    this.editing.set(null);
    this.toast.show(this.i18n.t('common.deleted'));
  }
}
