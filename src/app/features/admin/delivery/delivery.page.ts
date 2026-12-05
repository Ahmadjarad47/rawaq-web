import { ChangeDetectionStrategy, Component, computed, inject, signal, viewChild } from '@angular/core';
import { MatPaginator } from '@angular/material/paginator';
import { MatSort } from '@angular/material/sort';
import { Confirm, Empty, FDatePipe, MATERIAL_UI, PageHead, Pill, PillKind, TPipe, tableSource } from '../../../shared/ui';
import { I18n } from '../../../core/i18n/i18n.service';
import { Toast } from '../../../core/toast.service';
import { ActivityFacade } from '../../../core/activity.facade';
import { OrdersFacade } from '../orders/orders.facade';
import { CustomersFacade } from '../customers/customers.facade';
import { STAGES, withStage } from '../../../domain/orders/order';
import { Job, JobKind, JobStatus, deliveryKpis, isWeekend, jobsFor, readyToSchedule, stageForStatus, weekDays, weekStart } from '../../../domain/delivery/delivery';
import { addDays, newId, today } from '../../../domain/shared/dates';
import { COMMON } from '../../../i18n/common';
import { DeliveryFacade } from './delivery.facade';
import { MESSAGES, logPair } from './delivery.i18n';
import { JobModal, OrderOption } from './job-modal';
import { ProductsFacade } from '../catalog/products.facade';
import { Door3dModal } from '../shared/door-3d-modal';
import { Door3dRequest, mainItem, orderItemSpec } from '../shared/door-3d.helpers';
import { registerDoor3dI18n } from '../shared/door-3d.i18n';

@Component({
  selector: 'app-delivery-page',
  imports: [...MATERIAL_UI, PageHead, TPipe, Empty, Pill, FDatePipe, JobModal, Door3dModal],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './delivery.page.html',
  styleUrl: './delivery.page.scss',
})
export default class Page {
  private readonly i18n = inject(I18n);
  private readonly toast = inject(Toast);
  private readonly confirm = inject(Confirm);
  private readonly activity = inject(ActivityFacade);
  private readonly orders = inject(OrdersFacade);
  private readonly customers = inject(CustomersFacade);
  private readonly products = inject(ProductsFacade);
  protected readonly d = inject(DeliveryFacade);
  protected readonly weekOffset = signal(0);
  protected readonly editing = signal<{ job: Job; isNew: boolean } | null>(null);
  protected readonly now = today();
  protected readonly view3d = signal<Door3dRequest | null>(null);

  protected readonly days = computed(() => weekDays(weekStart(this.now, this.weekOffset())));
  protected readonly kpis = computed(() => deliveryKpis(this.d.items(), this.now, weekDays(weekStart(this.now))));
  protected readonly toSchedule = computed(() => readyToSchedule(this.orders.items(), this.d.items()));
  protected readonly teams = this.d.teams;
  protected readonly options = computed<OrderOption[]>(() => {
    const cur = this.editing()?.job.orderId;
    return this.orders.items()
      .filter((o) => o.status !== 'cancelled' && (o.stage === 3 || o.stage === 4 || o.id === cur))
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((o) => ({ id: o.id, label: `${o.id} — ${this.customerName(o.customerId)}`, site: o.site, kind: (o.stage >= 4 ? 'installation' : 'delivery') as JobKind }));
  });

  protected readonly weekCols = computed(() => ['team', ...this.days()]);
  protected readonly cols = ['order', 'name', 'address', 'kind', 'due', 'actions'];
  protected readonly sort = viewChild(MatSort);
  protected readonly pager = viewChild(MatPaginator);
  protected readonly ds = tableSource(this.toSchedule, {
    sort: this.sort, paginator: this.pager,
    accessors: { order: (r) => r.order.id, name: (r) => this.customerName(r.order.customerId), address: (r) => r.order.site, kind: (r) => r.kind, due: (r) => r.order.dueDate },
  });

  constructor() {
    inject(I18n).add(MESSAGES);
    registerDoor3dI18n();
    void this.products.load();
    void this.orders.load(); void this.customers.load(); void this.d.loadAll();
  }
  protected customerName(id: string): string { return this.customers.byId(id)?.name ?? '—'; }
  protected dayLabel(iso: string): string { return this.i18n.date(iso, { weekday: 'short', day: '2-digit', month: 'numeric' }); }
  protected teamName(t: { name: string; nameEn?: string }): string { return this.i18n.pick(t.name, t.nameEn); }
  protected weekend(iso: string): boolean { return isWeekend(iso); }
  protected cell(teamId: string, date: string): Job[] { return jobsFor(this.d.items(), teamId, date); }
  protected statusKind(s: JobStatus): PillKind { return s === 'done' ? 'ok' : s === 'failed' ? 'bad' : s === 'on_the_way' ? 'info' : 'neutral'; }
  protected shift(n: number): void { this.weekOffset.update((w) => w + n); }

  protected create(opts: { orderId?: string; teamId?: string; date?: string; kind?: JobKind } = {}): void {
    const o = this.orders.byId(opts.orderId);
    const kind: JobKind = opts.kind ?? (o && o.stage >= 4 ? 'installation' : 'delivery');
    const team = this.d.teams().find((t) => t.id === opts.teamId) ?? this.d.teams().find((t) => t.kind === kind);
    this.editing.set({
      isNew: true,
      job: { id: newId('j'), orderId: o?.id ?? '', kind: team?.kind ?? kind, teamId: team?.id ?? '', date: opts.date ?? this.nextWorkDay(), window: 'am', status: 'planned', address: o?.site ?? '' },
    });
  }
  private nextWorkDay(): string {
    let x = this.now;
    while (isWeekend(x)) x = addDays(x, 1);
    return x;
  }
  /** opens the 3D viewer straight in the installation simulation for the order's main (biggest) item */
  protected previewInstall(orderId: string): void {
    const o = this.orders.byId(orderId);
    const m = o && mainItem(o, (id) => this.products.byId(id));
    if (!o || !m) return;
    this.view3d.set({
      spec: orderItemSpec(m.item, m.product), heading: this.i18n.pick(m.product.name, m.product.nameEn),
      subtitle: `${o.id} · ${this.customerName(o.customerId)} · ${o.site}`, install: true,
    });
  }
  protected canPreview(orderId: string): boolean {
    const o = this.orders.byId(orderId);
    return !!o && !!mainItem(o, (id) => this.products.byId(id));
  }
  /** Escape/overlay closes only the top modal while the 3D viewer is open */
  protected closeJob(): void { if (!this.view3d()) this.editing.set(null); }
  protected edit(j: Job): void { this.editing.set({ job: j, isNew: false }); }

  protected async save(job: Job): Promise<void> {
    const prev = this.d.byId(job.id);
    await this.d.save(job);
    const kindLabel = (l: 'ar' | 'en') => MESSAGES[l]['delivery.kind.' + job.kind];
    if (!prev) {
      await this.activity.log('delivery', ...logPair('delivery.log.created', (l) => ({ kind: kindLabel(l), id: job.orderId })));
    }
    const o = this.orders.byId(job.orderId);
    if (o && job.status !== prev?.status) {
      const next = stageForStatus(job, job.status, o.stage);
      if (next !== null) {
        await this.orders.save(withStage(o, next));
        const sk = 'stage.' + STAGES[next];
        await this.activity.log('stage', ...logPair('delivery.log.done', (l) => ({ kind: kindLabel(l), id: o.id, stage: this.stageText(l, sk) })));
      } else if (job.status === 'failed') {
        await this.activity.log('delivery', ...logPair('delivery.log.failed', (l) => ({ kind: kindLabel(l), id: o.id })));
      }
    }
    this.editing.set(null);
    this.toast.show(this.i18n.t('common.saved'));
  }
  private stageText(l: 'ar' | 'en', key: string): string { return COMMON[l][key]; }

  protected async remove(): Promise<void> {
    const e = this.editing();
    if (!e || !(await this.confirm.ask(this.i18n.t('delivery.confirmDelete')))) return;
    await this.d.remove(e.job.id);
    this.editing.set(null);
    this.toast.show(this.i18n.t('common.deleted'));
  }
}
