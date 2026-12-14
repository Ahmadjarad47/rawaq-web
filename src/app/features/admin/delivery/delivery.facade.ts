import { Injectable, computed, inject, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { DATA_MODE } from '../../../data/data.config';
import { JOBS, TEAMS } from '../../../data/ports/delivery.tokens';
import { EntityStore } from '../../../data/entity-store';
import { CRM_ERR_MESSAGES } from '../../../data/http/crm.errors';
import { InsightsApi } from '../../../data/http/insights.api';
import { DeliveryKpis as ServerKpis } from '../../../data/http/insights.mapper';
import { OperationsApi } from '../../../data/http/operations.api';
import { OPS_ERR_MESSAGES, isOpsConflict, opsErrorText } from '../../../data/http/operations.errors';
import { jobFieldsChanged } from '../../../data/http/operations.mapper';
import { jobsWindow } from '../../../data/http/operations.providers';
import { Job, JobStatus, Team, ToScheduleRow, stageForStatus } from '../../../domain/delivery/delivery';
import { IsoDate, addDays } from '../../../domain/shared/dates';
import { OrdersFacade } from '../orders/orders.facade';
import { CalendarFacade } from './calendar.facade';

const HTTP = DATA_MODE === 'http';

/**
 * Delivery jobs and teams. mock: the localStorage repositories, the page applies the order stage itself.
 * http: jobs are read by range (`GET /jobs?from&to` for the board window, `?week=` for a week outside it, merged into one list), the waiting list is
 * `GET /jobs/ready-to-schedule`, and every change is a command with `If-Match` (create/update/status/delete). A status change answers `{job, order|null}`:
 * the order's new state is applied to the orders facade (no separate stage write). A 412/409/404 re-reads the loaded range and the waiting list.
 */
@Injectable({ providedIn: 'root' })
export class DeliveryFacade extends EntityStore<Job> {
  private readonly api = HTTP ? inject(OperationsApi) : null;
  private readonly insights = HTTP ? inject(InsightsApi) : null;
  /** http: GET /insights/delivery (today / this week / failed / open over ALL jobs, not just the loaded window); null until read and in mock */
  readonly report = signal<ServerKpis | null>(null);
  private readonly teamRepo = inject(TEAMS);
  private readonly orders = inject(OrdersFacade);
  private readonly i18n = inject(I18n);
  private readonly calendar = inject(CalendarFacade);
  private readonly _teams = signal<Team[]>([]);
  readonly teams = this._teams.asReadonly();
  readonly teamsById = computed(() => new Map(this._teams().map((t) => [t.id, t])));
  /** http: orders ready for a delivery/installation job and without a live one (server list) */
  readonly ready = signal<ToScheduleRow[]>([]);
  /** http: the board window whose jobs are in `items`, plus the start of every other week read on demand (`?week=`) */
  private window: { from: IsoDate; to: IsoDate } | null = null;
  private readonly extraWeeks = new Set<IsoDate>();
  private httpLoad?: Promise<void>;

  constructor() { super(inject(JOBS)); this.i18n.add(CRM_ERR_MESSAGES); this.i18n.add(OPS_ERR_MESSAGES); }

  /** teams + jobs (+ the waiting list in http), once */
  async loadAll(): Promise<void> {
    if (!this.api) {
      await this.load();
      if (!this._teams().length) this._teams.set(await this.teamRepo.list());
      return;
    }
    const api = this.api;
    await (this.httpLoad ??= (async () => {
      const w = jobsWindow();
      const [jobs, teams] = await Promise.all([api.listJobs(w), api.listTeams(), this.refreshReady(), this.refreshKpis()]);
      this.window = w;
      this.setLocal(jobs); this._teams.set(teams);
    })().catch((e) => { this.httpLoad = undefined; this.loaded.set(true); throw e; }));
  }

  /** http: makes sure the week (Sunday..Saturday) of `start` is loaded; a week outside the board window is read with `?week=` and merged in */
  async ensureWeek(start: IsoDate): Promise<void> {
    const api = this.api;
    if (!api) return;
    await this.httpLoad;
    const end = addDays(start, 6);
    const w = this.window;
    if (this.extraWeeks.has(start) || (w && start >= w.from && end <= w.to)) return;
    this.mergeRange(start, end, await api.listJobs({ week: start }));
    this.extraWeeks.add(start);
  }
  /** jobs inside [from, to] are replaced by the fresh rows (a moved/deleted job disappears), the rest stay */
  private mergeRange(from: IsoDate, to: IsoDate, fresh: Job[]): void {
    this.setLocal([...this.items().filter((j) => j.date < from || j.date > to), ...fresh]);
  }
  /** http: re-reads the delivery KPIs (an unchanged report answers 304); keeps the numbers shown when it fails */
  async refreshKpis(): Promise<void> {
    if (!this.insights) return;
    try { this.report.set(await this.insights.delivery()); } catch { /* keep the numbers shown */ }
  }
  /** http: the waiting list (no-op in mock, the page derives it from the orders) */
  async refreshReady(): Promise<void> {
    if (!this.api) return;
    try { this.ready.set(await this.api.readyToSchedule()); } catch { /* keep the list shown */ }
  }

  /**
   * Creates (no server version yet) or edits a job. http: POST / PUT (skipped when only the status changed: a `done` job is not editable) and, when the status
   * changed, `POST /jobs/{id}/status` with the version the PUT answered; the order it moved (done) goes to the orders facade. mock: plain save, the page moves the order.
   */
  async saveJob(job: Job): Promise<Job> {
    const api = this.api;
    if (!api) return super.save(job);
    const status: JobStatus = job.status;
    let saved: Job;
    try {
      if (job.version === undefined) {
        saved = await api.createJob(job);
        this.removeLocal(job.id);
      } else {
        const prev = this.byId(job.id); // part 16: a job opened from the calendar may be outside the loaded board range: then its fields are sent as they are
        saved = !prev || jobFieldsChanged(prev, job) ? await api.updateJob({ ...job, version: prev?.version ?? job.version }) : prev;
        if (status !== saved.status) {
          const r = await api.setJobStatus(saved, status);
          saved = r.job;
          if (r.order) this.orders.applyState(r.order);
        }
      }
    } catch (e) { await this.recover(e); throw e; }
    this.upsertLocal(saved);
    await Promise.all([this.refreshReady(), this.refreshKpis()]);
    return saved;
  }
  /** moves the order after a job status change in mock mode (http: the server did it); returns the stage it reached or null */
  async applyMockStage(job: Job): Promise<number | null> {
    if (this.api) return null;
    const o = this.orders.byId(job.orderId);
    const next = o ? stageForStatus(job, job.status, o.stage) : null;
    if (o && next !== null) await this.orders.setStage(o, next);
    return next;
  }
  /** DELETE with If-Match (planned/failed only) */
  async deleteJob(job: Job): Promise<void> {
    const api = this.api;
    if (!api) return super.remove(job.id);
    const cur = this.byId(job.id) ?? job;
    try { await api.removeJob(cur); } catch (e) { await this.recover(e); throw e; }
    this.removeLocal(job.id);
    await Promise.all([this.refreshReady(), this.refreshKpis()]);
  }

  // ---- teams (no screen yet: commands for when it lands) ----
  async saveTeam(t: Team): Promise<Team> {
    const api = this.api;
    if (!api) { const saved = await this.teamRepo.save(t); this._teams.update((l) => (l.some((x) => x.id === t.id) ? l.map((x) => (x.id === t.id ? saved : x)) : [...l, saved])); return saved; }
    const isNew = t.version === undefined;
    let saved: Team;
    try { saved = isNew ? await api.createTeam(t) : await api.updateTeam(t); } catch (e) { await this.recover(e); throw e; }
    this._teams.update((l) => [...l.filter((x) => x.id !== t.id && x.id !== saved.id), saved]);
    return saved;
  }
  async removeTeam(t: Team): Promise<void> {
    const api = this.api;
    if (!api) { await this.teamRepo.remove(t.id); this._teams.update((l) => l.filter((x) => x.id !== t.id)); return; }
    try { await api.removeTeam(t); } catch (e) { await this.recover(e); throw e; }
    this._teams.update((l) => l.filter((x) => x.id !== t.id));
  }

  /** the (ar/en) words of an API failure, for the toast */
  errorText(e: unknown): string { return opsErrorText(e, this.i18n); }
  /** a stale/conflicting write means our rows are stale: re-read the loaded range, the teams and the waiting list (and the orders when one left its stage) */
  private async recover(e: unknown): Promise<void> {
    if (!this.api || !isOpsConflict(e)) return;
    await this.refreshLoaded();
    await this.orders.refresh().catch(() => undefined);
  }
  /** http: re-reads the loaded job range(s), the teams and the waiting list (live events from other users); no-op in mock or before the first load */
  async refreshLoaded(): Promise<void> {
    void this.calendar.refreshIfOpen(); // part 16: the calendar tab, when open, follows the same live events (jobs, teams, orders)
    const api = this.api;
    if (!api || !this.window) return;
    try {
      const w = this.window;
      const weeks = [...this.extraWeeks];
      const [jobs, teams, extra] = await Promise.all([w ? api.listJobs(w) : Promise.resolve(null), api.listTeams(), Promise.all(weeks.map((s) => api.listJobs({ week: s })))]);
      if (jobs && w) this.mergeRange(w.from, w.to, jobs);
      weeks.forEach((s, i) => this.mergeRange(s, addDays(s, 6), extra[i]));
      this._teams.set(teams);
    } catch { /* offline: keep what is shown */ }
    await Promise.all([this.refreshReady(), this.refreshKpis()]);
  }
}
