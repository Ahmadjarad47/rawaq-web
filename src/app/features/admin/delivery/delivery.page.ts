import { permChecker } from '../../../core/auth/can';
import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, viewChild } from '@angular/core';
import { MatPaginator } from '@angular/material/paginator';
import { MatSort } from '@angular/material/sort';
import { Confirm, Empty, FDatePipe, MATERIAL_UI, PageHead, Pill, PillKind, TPipe, tableSource } from '../../../shared/ui';
import { I18n } from '../../../core/i18n/i18n.service';
import { Toast } from '../../../core/toast.service';
import { ActivityFacade } from '../../../core/activity.facade';
import { OrdersFacade } from '../orders/orders.facade';
import { CustomersFacade } from '../customers/customers.facade';
import { DATA_MODE } from '../../../data/data.config';
import { STAGES, orderNo } from '../../../domain/orders/order';
import { Job, JobKind, JobStatus, ToScheduleRow, deliveryKpis, isWeekend, jobsFor, readyToSchedule, weekDays, weekStart } from '../../../domain/delivery/delivery';
import { addDays, newId, today } from '../../../domain/shared/dates';
import { COMMON } from '../../../i18n/common';
import { DeliveryFacade } from './delivery.facade';
import { MESSAGES, logPair } from './delivery.i18n';
import { JobModal, OrderOption } from './job-modal';
import { TeamPerformanceTab } from './team-performance.tab';
import { CalendarTab } from './calendar.tab';
import { CalendarFacade } from './calendar.facade';
import { MESSAGES as CALENDAR_MESSAGES } from './calendar.i18n';
import { TeamsTab } from './teams.tab';
import { TeamPerformanceFacade } from './team-performance.facade';
import { MESSAGES as PERFORMANCE_MESSAGES } from './team-performance.i18n';
import { ProductsFacade } from '../catalog/products.facade';
import { Door3dModal } from '../shared/door-3d-modal';
import { Door3dRequest, mainItem, orderItemSpec } from '../shared/door-3d.helpers';
import { registerDoor3dI18n } from '../shared/door-3d.i18n';

const HTTP = DATA_MODE === 'http';

@Component({
  selector: 'app-delivery-page',
  imports: [...MATERIAL_UI, NgTemplateOutlet, PageHead, TPipe, Empty, Pill, FDatePipe, JobModal, Door3dModal, TeamPerformanceTab, CalendarTab, TeamsTab],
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
  protected readonly can = permChecker();
  protected readonly weekOffset = signal(0);
  protected readonly editing = signal<{ job: Job; isNew: boolean } | null>(null);
  protected readonly now = today();
  protected readonly view3d = signal<Door3dRequest | null>(null);
  /** part 24: the team performance tab (http only, delivery.view) */
  protected readonly perf = inject(TeamPerformanceFacade).available;
  /** part 16: the calendar tab (http only); the teams tab works in both builds */
  protected readonly calendar = inject(CalendarFacade).available;

  protected readonly days = computed(() => weekDays(weekStart(this.now, this.weekOffset())));
  /** http: the server's counts over all jobs; mock: derived from the jobs in the store */
  protected readonly kpis = computed(() => this.d.report() ?? deliveryKpis(this.d.items(), this.now, weekDays(weekStart(this.now))));
  /** http: the server's waiting list; mock: orders in stage 3/4 without a live job */
  protected readonly toSchedule = computed<ToScheduleRow[]>(() => HTTP ? this.d.ready() : readyToSchedule(this.orders.items(), this.d.items()).map(({ order, kind }) => ({
    orderId: order.id, orderNo: orderNo(order), customerName: this.customerName(order.customerId), site: order.site, dueDate: order.dueDate, kind,
  })));
  protected readonly teams = this.d.teams;
  protected readonly options = computed<OrderOption[]>(() => {
    const cur = this.editing()?.job.orderId;
    return this.orders.items()
      .filter((o) => o.status !== 'cancelled' && (o.stage === 3 || o.stage === 4 || o.id === cur))
      .sort((a, b) => orderNo(a).localeCompare(orderNo(b)))
      .map((o) => ({ id: o.id, label: `${orderNo(o)} — ${o.customerName ?? this.customerName(o.customerId)}`, site: o.site, kind: (o.stage >= 4 ? 'installation' : 'delivery') as JobKind }));
  });

  protected readonly weekCols = computed(() => ['team', ...this.days()]);
  protected readonly cols = ['order', 'name', 'address', 'kind', 'due', 'actions'];
  protected readonly sort = viewChild(MatSort);
  protected readonly pager = viewChild(MatPaginator);
  protected readonly ds = tableSource(this.toSchedule, {
    sort: this.sort, paginator: this.pager,
    accessors: { order: (r) => r.orderNo, name: (r) => r.customerName, address: (r) => r.site, kind: (r) => r.kind, due: (r) => r.dueDate },
  });

  constructor() {
    inject(I18n).add(MESSAGES);
    inject(I18n).add(PERFORMANCE_MESSAGES);
    inject(I18n).add(CALENDAR_MESSAGES);
    registerDoor3dI18n();
    void this.products.load();
    void this.orders.load(); void this.customers.load();
    this.d.loadAll().catch((e) => this.toast.show(this.d.errorText(e)));
    // http: the board shows one week at a time; weeks outside the loaded window are read on demand
    effect(() => { const start = this.days()[0]; void this.d.ensureWeek(start).catch((e) => this.toast.show(this.d.errorText(e))); });
  }
  protected customerName(id: string): string { return this.customers.byId(id)?.name ?? '—'; }
  /** the order number shown on a week chip (server jobs carry it; a mock job falls back to the order's number) */
  protected jobOrderNo(j: Job): string { const o = this.orders.byId(j.orderId); return j.orderNo ?? (o ? orderNo(o) : j.orderId); }
  protected dayLabel(iso: string): string { return this.i18n.date(iso, { weekday: 'short', day: '2-digit', month: 'numeric' }); }
  protected teamName(t: { name: string; nameEn?: string }): string { return this.i18n.pick(t.name, t.nameEn); }
  protected weekend(iso: string): boolean { return isWeekend(iso); }
  protected cell(teamId: string, date: string): Job[] { return jobsFor(this.d.items(), teamId, date); }
  protected statusKind(s: JobStatus): PillKind { return s === 'done' ? 'ok' : s === 'failed' ? 'bad' : s === 'on_the_way' ? 'info' : 'neutral'; }
  protected shift(n: number): void { this.weekOffset.update((w) => w + n); }

  protected async create(opts: { orderId?: string; teamId?: string; date?: string; kind?: JobKind } = {}): Promise<void> {
    await this.orders.ensure([opts.orderId]); // http: a targeted GET /orders/{id} when the order is not in the loaded working set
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
  protected async previewInstall(orderId: string): Promise<void> {
    await this.orders.ensure([orderId]);
    const o = this.orders.byId(orderId);
    const m = o && mainItem(o, (id) => this.products.byId(id));
    if (!o || !m) return;
    this.view3d.set({
      spec: orderItemSpec(m.item, m.product), heading: this.i18n.pick(m.product.name, m.product.nameEn),
      subtitle: `${orderNo(o)} · ${this.customerName(o.customerId)} · ${o.site}`, install: true,
    });
  }
  protected canPreview(orderId: string): boolean {
    const o = this.orders.byId(orderId);
    return !!o && !!mainItem(o, (id) => this.products.byId(id));
  }
  /** Escape/overlay closes only the top modal while the 3D viewer is open */
  protected closeJob(): void { if (!this.view3d()) this.editing.set(null); }
  protected edit(j: Job): void {
    // a job opened from the calendar may belong to an order outside the loaded working set: read it so the order list of the form has it
    void this.orders.ensure([j.orderId]).finally(() => this.editing.set({ job: j, isNew: false }));
  }

  protected async save(job: Job): Promise<void> {
    const prev = this.d.byId(job.id);
    try { await this.d.saveJob(job); } catch (e) { this.toast.show(this.d.errorText(e)); return; }
    // http: the server writes the activity log and moved the order (done) in the same transaction; mock: log + move it here
    if (!HTTP) {
      const kindLabel = (l: 'ar' | 'en') => MESSAGES[l]['delivery.kind.' + job.kind];
      const no = this.jobOrderNo(job);
      if (!prev) await this.activity.log('delivery', ...logPair('delivery.log.created', (l) => ({ kind: kindLabel(l), id: no })));
      if (job.status !== prev?.status) {
        const next = await this.d.applyMockStage(job);
        if (next !== null) {
          const sk = 'stage.' + STAGES[next];
          await this.activity.log('stage', ...logPair('delivery.log.done', (l) => ({ kind: kindLabel(l), id: no, stage: this.stageText(l, sk) })));
        } else if (job.status === 'failed') {
          await this.activity.log('delivery', ...logPair('delivery.log.failed', (l) => ({ kind: kindLabel(l), id: no })));
        }
      }
    }
    this.editing.set(null);
    this.toast.show(this.i18n.t('common.saved'));
  }
  private stageText(l: 'ar' | 'en', key: string): string { return COMMON[l][key]; }

  protected async remove(): Promise<void> {
    const e = this.editing();
    if (!e || !(await this.confirm.ask(this.i18n.t('delivery.confirmDelete')))) return;
    try { await this.d.deleteJob(e.job); } catch (err) { this.toast.show(this.d.errorText(err)); return; }
    this.editing.set(null);
    this.toast.show(this.i18n.t('common.deleted'));
  }
}
