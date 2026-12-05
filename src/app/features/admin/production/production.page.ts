import { ChangeDetectionStrategy, Component, computed, inject, signal, viewChild } from '@angular/core';
import { MatPaginator } from '@angular/material/paginator';
import { MatSort } from '@angular/material/sort';
import { Alert, Empty, FDatePipe, MATERIAL_UI, PageHead, Pill, TPipe, tableSource } from '../../../shared/ui';
import { I18n } from '../../../core/i18n/i18n.service';
import { Toast } from '../../../core/toast.service';
import { ActivityFacade } from '../../../core/activity.facade';
import { OrdersFacade } from '../orders/orders.facade';
import { CustomersFacade } from '../customers/customers.facade';
import { withStage } from '../../../domain/orders/order';
import { Station, queueEta, stationLoad, workDays } from '../../../domain/production/production';
import { today } from '../../../domain/shared/dates';
import { ProductionFacade } from './production.facade';
import { MESSAGES, logText } from './production.i18n';
import { StationEditor } from './station-editor';

@Component({
  selector: 'app-production-page',
  imports: [...MATERIAL_UI, Alert, PageHead, TPipe, Empty, Pill, FDatePipe, StationEditor],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './production.page.html',
  styleUrl: './production.page.scss',
})
export default class Page {
  private readonly i18n = inject(I18n);
  private readonly toast = inject(Toast);
  private readonly activity = inject(ActivityFacade);
  private readonly orders = inject(OrdersFacade);
  private readonly customers = inject(CustomersFacade);
  protected readonly prod = inject(ProductionFacade);
  protected readonly editing = signal<Station | null>(null);

  protected readonly days = computed(() => workDays(today(), 14));
  protected readonly load = computed(() => stationLoad(this.orders.items(), this.prod.stations(), this.days(), today()));
  protected readonly queue = computed(() => queueEta(this.orders.items(), this.prod.items(), today()));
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
    accessors: { order: (r) => r.orderId, customer: (r) => this.customer(r.orderId), due: (r) => r.dueDate, eta: (r) => r.etaDate },
  });

  constructor() {
    inject(I18n).add(MESSAGES);
    void this.orders.load(); void this.customers.load(); void this.prod.load();
  }
  protected dayLabel(iso: string): string { return this.i18n.date(iso, { weekday: 'short', day: '2-digit', month: 'numeric' }); }
  protected customer(orderId: string): string {
    const o = this.orders.byId(orderId);
    const c = this.customers.byId(o?.customerId);
    return c?.name ?? '—';
  }
  protected stationName(s: Station): string { return this.i18n.pick(s.name, s.nameEn); }

  protected async start(orderId: string): Promise<void> {
    const o = this.orders.byId(orderId);
    if (!o || o.stage !== 0) return;
    await this.orders.save(withStage(o, 1));
    await this.activity.log('stage', ...logText('production.log.start', { id: o.id }));
    this.toast.show(this.i18n.t('production.started', { id: o.id }));
  }
  protected async saveStation(s: Station): Promise<void> {
    await this.prod.save(s);
    this.editing.set(null);
    await this.activity.log('production', ...logText('production.log.cap', { name: this.i18n.pick(s.name, s.nameEn), n: s.doorsPerDay }));
    this.toast.show(this.i18n.t('common.saved'));
  }
}
