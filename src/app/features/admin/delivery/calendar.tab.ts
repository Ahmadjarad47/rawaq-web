import { CdkDrag, CdkDragDrop, CdkDropList, CdkDropListGroup } from '@angular/cdk/drag-drop';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, output, signal } from '@angular/core';
import { Router } from '@angular/router';
import { permChecker } from '../../../core/auth/can';
import { I18n } from '../../../core/i18n/i18n.service';
import { Toast } from '../../../core/toast.service';
import { CalendarApi } from '../../../data/http/calendar.api';
import { documentErrorText } from '../../../data/http/document.service';
import {
  CALENDAR_KINDS, CALENDAR_STATUSES, CalendarDay, CalendarEntry, CalendarKind, CalendarLane, CalendarLoad, dropRefusal, dropWarnings, entriesAt, entriesOn, entryStatusKey, entryTone, loadAt,
} from '../../../domain/delivery/calendar';
import { Job, JobStatus } from '../../../domain/delivery/delivery';
import { onTimeTone } from '../../../domain/delivery/team-performance';
import { Alert, Confirm, Empty, FDatePipe, MATERIAL_UI, Modal, Pill, TPipe } from '../../../shared/ui';
import { CalendarFacade } from './calendar.facade';
import { MESSAGES } from './calendar.i18n';
import { HolidaysModal } from './holidays.modal';

/** where a chip is dropped: a lane and a day (week view), or a day only (month view: the team stays) */
interface DropSpot { teamId: string | null; date: string }
const MONTH_CHIPS = 4;

/**
 * "التقويم" (part 16, http): the week (a lane per team x 7 days, the load against the capacity in every cell) and the month (six weeks, compact chips) of the delivery and installation jobs
 * and the scheduled service visits, with the weekend, the public holidays and the filters. A chip is dragged to another day / team (CDK drag-drop): the client checks the server rules first
 * (no weekend, same team kind, nothing final), asks before a holiday or an over-booked day, then the facade moves it (PUT /jobs/{id} or the visit schedule, If-Match). A click opens a quick
 * panel: the order, the ticket, the job edit form (the page's), the QR job card; a lane cell with work prints the day sheet.
 */
@Component({
  selector: 'app-calendar-tab',
  imports: [...MATERIAL_UI, CdkDropListGroup, CdkDropList, CdkDrag, Alert, Empty, FDatePipe, Modal, Pill, TPipe, HolidaysModal],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './calendar.tab.html',
  styleUrl: './calendar.tab.scss',
})
export class CalendarTab {
  protected readonly f = inject(CalendarFacade);
  protected readonly i18n = inject(I18n);
  private readonly api = inject(CalendarApi);
  private readonly toast = inject(Toast);
  private readonly confirm = inject(Confirm);
  private readonly router = inject(Router);
  protected readonly can = permChecker();
  /** the page opens its job form for "edit job" */
  readonly editJob = output<Job>();

  protected readonly kinds = CALENDAR_KINDS;
  protected readonly statuses = CALENDAR_STATUSES;
  protected readonly data = this.f.data;
  protected readonly days = computed<CalendarDay[]>(() => this.data()?.days ?? []);
  protected readonly lanes = computed<CalendarLane[]>(() => this.data()?.teams ?? []);
  protected readonly weeks = computed<CalendarDay[][]>(() => {
    const d = this.days();
    return Array.from({ length: Math.ceil(d.length / 7) }, (_, i) => d.slice(i * 7, i * 7 + 7));
  });
  protected readonly monthOf = computed(() => this.f.anchor().slice(0, 7));
  protected readonly title = computed(() => {
    const p = this.f.period();
    return this.f.view() === 'week'
      ? `${this.i18n.date(p.from)} – ${this.i18n.date(p.to)}`
      : this.i18n.date(this.f.anchor().slice(0, 8) + '15', { month: 'long', year: 'numeric' });
  });
  protected readonly open = signal<CalendarEntry | null>(null);
  protected readonly holidaysOpen = signal(false);
  protected readonly moving = signal(false);

  constructor() {
    this.i18n.add(MESSAGES);
    void this.f.open().catch((e) => this.toast.show(this.errorText(e)));
    inject(DestroyRef).onDestroy(() => this.f.close());
  }

  // ---- reading ----
  protected laneName(l: { name: string; nameEn?: string }): string { return this.i18n.pick(l.name, l.nameEn); }
  /** spec 16 R18: the part 24 on-time share of the lane for the shown period, in the colours of the team performance tab */
  protected onTimeTone = onTimeTone;
  protected pct(n: number): string { return this.i18n.number(n, 1) + '%'; }
  protected laneOf(id: string): CalendarLane | undefined { return this.lanes().find((l) => l.id === id); }
  protected cell(teamId: string, date: string): CalendarEntry[] { return entriesAt(this.data()?.entries ?? [], teamId, date); }
  protected dayEntries(date: string): CalendarEntry[] { return entriesOn(this.data()?.entries ?? [], date); }
  protected load(teamId: string, date: string): CalendarLoad | undefined { return loadAt(this.data()?.load ?? [], teamId, date); }
  protected dayLabel(iso: string): string { return this.i18n.date(iso, { weekday: 'short', day: '2-digit', month: 'numeric' }); }
  protected weekdayLabel(iso: string): string { return this.i18n.date(iso, { weekday: 'short' }); }
  protected dayNumber(iso: string): number { return Number(iso.slice(8, 10)); }
  protected statusKey(e: CalendarEntry): string { return entryStatusKey(e); }
  protected tone(e: CalendarEntry) { return entryTone(e); }
  protected kindKey(k: CalendarKind): string { return k === 'service' ? 'cal.kind.service' : 'delivery.kind.' + k; }
  protected monthChips(date: string): CalendarEntry[] { return this.dayEntries(date).slice(0, MONTH_CHIPS); }
  protected moreCount(date: string): number { return Math.max(0, this.dayEntries(date).length - MONTH_CHIPS); }
  protected spot(teamId: string | null, date: string): DropSpot { return { teamId, date }; }
  /** a chip the user may drag: a job with delivery.edit, a visit with aftersales.edit, nothing final */
  protected canMove(e: CalendarEntry): boolean {
    if (e.status === 'done') return false;
    return e.type === 'job' ? this.can('delivery.edit') : this.can('aftersales.edit');
  }

  // ---- navigation and filters ----
  protected setView(v: 'week' | 'month'): void { void this.f.setView(v).catch((e) => this.toast.show(this.errorText(e))); }
  protected step(n: number): void { void this.f.step(n).catch((e) => this.toast.show(this.errorText(e))); }
  protected goToday(): void { void this.f.goToday().catch((e) => this.toast.show(this.errorText(e))); }
  protected filter(key: 'teamId' | 'kind' | 'status', value: string): void {
    const next = { ...this.f.filters() } as Record<string, string | undefined>;
    next[key] = value || undefined;
    void this.f.setFilters(next as { teamId?: string; kind?: CalendarKind; status?: JobStatus }).catch((e) => this.toast.show(this.errorText(e)));
  }
  protected showDay(date: string): void { this.f.anchor.set(date); this.setView('week'); }

  // ---- drag and drop ----
  protected async dropped(ev: CdkDragDrop<DropSpot, DropSpot, CalendarEntry>): Promise<void> {
    const e = ev.item.data;
    const target = ev.container.data;
    if (!e || !target || this.moving()) return;
    const lane = this.laneOf(target.teamId ?? e.teamId);
    const data = this.data();
    if (!lane || !data) return;
    const refusal = dropRefusal(e, lane, target.date, data.today);
    if (refusal === 'same') return;
    if (refusal) { this.toast.show(this.i18n.t('cal.refuse.' + refusal)); return; }
    if (!this.canMove(e)) { this.toast.show(this.i18n.t('cal.refuse.noPermission')); return; }
    const warnings = dropWarnings(data, lane, target.date, lane.id === e.teamId && target.date === e.date ? { ...e, status: 'failed' } : e);
    if (warnings.length) {
      const day = data.days.find((d) => d.date === target.date);
      const count = (this.load(lane.id, target.date)?.count ?? 0) + 1;
      const lines = warnings.map((w) => w === 'holiday'
        ? this.i18n.t('cal.warn.holiday', { name: day?.holiday ? this.i18n.pick(day.holiday.name, day.holiday.nameEn) : '' })
        : this.i18n.t('cal.warn.over', { count, capacity: lane.capacity }));
      if (!(await this.confirm.ask([...lines, this.i18n.t('cal.warn.ask')].join(' ')))) return;
    }
    this.moving.set(true);
    try {
      await this.f.move(e, lane.id, target.date);
      this.toast.show(this.i18n.t('cal.moved', { date: this.i18n.date(target.date) }));
    } catch (err) {
      this.toast.show(this.errorText(err));
    } finally { this.moving.set(false); }
  }

  // ---- quick panel ----
  protected show(e: CalendarEntry): void { this.open.set(e); }
  protected openOrder(e: CalendarEntry): void { this.open.set(null); void this.router.navigate(['/admin/orders'], { queryParams: { open: e.orderId } }); }
  protected openTicket(e: CalendarEntry): void { this.open.set(null); void this.router.navigate(['/admin/aftersales'], { queryParams: { ticket: e.id } }); }
  protected edit(e: CalendarEntry): void { this.open.set(null); this.editJob.emit(this.f.asJob(e)); }
  protected async card(e: CalendarEntry): Promise<void> {
    try { await this.api.jobCard(e.id, e.orderNo, this.i18n.lang()); } catch (err) { this.toast.show(documentErrorText(err, this.i18n)); }
  }
  protected async daySheet(teamId: string, date: string): Promise<void> {
    try { await this.api.daySheet(teamId, date, this.i18n.lang()); } catch (err) { this.toast.show(documentErrorText(err, this.i18n)); }
  }
  private errorText(e: unknown): string { return this.f.errorText(e, this.i18n); }
}
