import { Injectable, computed, inject, signal } from '@angular/core';
import { DATA_MODE } from '../../../data/data.config';
import { AftersalesApi } from '../../../data/http/aftersales.api';
import { CalendarApi } from '../../../data/http/calendar.api';
import { OperationsApi } from '../../../data/http/operations.api';
import { isOpsConflict, opsErrorText } from '../../../data/http/operations.errors';
import { I18n } from '../../../core/i18n/i18n.service';
import { CalendarData, CalendarEntry, CalendarFilters, CalendarView, Holiday, periodOf, shiftAnchor } from '../../../domain/delivery/calendar';
import { Job } from '../../../domain/delivery/delivery';
import { IsoDate, today } from '../../../domain/shared/dates';

const HTTP = DATA_MODE === 'http';

/**
 * The delivery calendar (part 16, http only): one read of GET /calendar for the view (a week or six weeks) and the filters. A drag-and-drop move is the ordinary job edit
 * (PUT /jobs/{id} with If-Match, so the rules of part 08 and the reschedule count of part 24 apply) or, for a service visit, POST /service-tickets/{id}/schedule.
 * A refused or stale move re-reads the calendar. Live events (jobs, teams, service-tickets, holidays) re-read it while the tab is open.
 */
@Injectable({ providedIn: 'root' })
export class CalendarFacade {
  private readonly api = HTTP ? inject(CalendarApi) : null;
  private readonly ops = HTTP ? inject(OperationsApi) : null;
  private readonly aftersales = HTTP ? inject(AftersalesApi) : null;
  /** the calendar needs the server (the demo builds keep the week board only) */
  readonly available = HTTP;
  readonly view = signal<CalendarView>('week');
  readonly anchor = signal<IsoDate>(today());
  readonly filters = signal<CalendarFilters>({});
  readonly data = signal<CalendarData | null>(null);
  readonly loading = signal(false);
  readonly error = signal<unknown>(null);
  readonly period = computed(() => periodOf(this.view(), this.anchor()));
  private opened = false;
  private seq = 0;

  /** the tab opened: read once, and from now on the live events re-read */
  async open(): Promise<void> { this.opened = true; if (!this.data()) await this.load(); }
  close(): void { this.opened = false; }
  async refreshIfOpen(): Promise<void> { if (this.opened) await this.load().catch(() => undefined); }

  setView(v: CalendarView): Promise<void> { this.view.set(v); return this.load(); }
  step(n: number): Promise<void> { this.anchor.update((a) => shiftAnchor(this.view(), a, n)); return this.load(); }
  goToday(): Promise<void> { this.anchor.set(today()); return this.load(); }
  setFilters(f: CalendarFilters): Promise<void> { this.filters.set(f); return this.load(); }

  async load(): Promise<void> {
    const api = this.api;
    if (!api) return;
    const n = ++this.seq;
    const { from, to } = this.period();
    this.loading.set(true);
    try {
      const d = await api.calendar(from, to, this.filters());
      if (n === this.seq) { this.data.set(d); this.error.set(null); }
    } catch (e) {
      if (n === this.seq) this.error.set(e);
      throw e;
    } finally { if (n === this.seq) this.loading.set(false); }
  }

  /** moves a job (PUT /jobs/{id}) or a visit (schedule) to another team and day; the window stays. Re-reads after, also after a refusal (the state moved). */
  async move(e: CalendarEntry, teamId: string, date: IsoDate): Promise<void> {
    if (!this.ops || !this.aftersales) return;
    try {
      if (e.type === 'job') await this.ops.updateJob(this.asJob(e, { teamId, date }));
      else await this.aftersales.scheduleTicket({ id: e.id, version: e.version }, date, e.window, teamId);
    } catch (err) {
      if (isOpsConflict(err) || (err as { status?: number })?.status === 412) await this.load().catch(() => undefined);
      throw err;
    }
    await this.load().catch(() => undefined);
  }

  /** a job entry as the job edit form takes it */
  asJob(e: CalendarEntry, over: Partial<Job> = {}): Job {
    const j: Job = {
      id: e.id, orderId: e.orderId, kind: e.kind === 'service' ? 'installation' : e.kind, teamId: e.teamId, date: e.date, window: e.window,
      status: e.status === 'scheduled' ? 'planned' : e.status, address: e.address, orderNo: e.orderNo, customerName: e.customerName, version: e.version,
    };
    if (e.notes) j.notes = e.notes;
    return { ...j, ...over };
  }

  /** the (ar/en) words of a failure, for the toast */
  errorText(e: unknown, i18n: I18n): string { return opsErrorText(e, i18n); }

  // ---- public holidays ----
  holidays(year: number): Promise<Holiday[]> { return this.api ? this.api.holidays(`${year}-01-01`, `${year}-12-31`) : Promise.resolve([]); }
  async addHoliday(h: Pick<Holiday, 'date' | 'name' | 'nameEn'>): Promise<Holiday> {
    if (!this.api) throw new Error('offline');
    const saved = await this.api.createHoliday(h);
    await this.refreshIfOpen();
    return saved;
  }
  async removeHoliday(h: Holiday): Promise<void> {
    if (!this.api) return;
    await this.api.removeHoliday(h);
    await this.refreshIfOpen();
  }
}
