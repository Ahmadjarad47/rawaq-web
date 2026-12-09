import { Injectable, computed, inject, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { DATA_MODE } from '../../../data/data.config';
import { INSPECTIONS } from '../../../data/ports/quality.tokens';
import { EntityStore } from '../../../data/entity-store';
import { CRM_ERR_MESSAGES } from '../../../data/http/crm.errors';
import { InsightsApi } from '../../../data/http/insights.api';
import { QualityReport } from '../../../data/http/insights.mapper';
import { InspectionQuery, OperationsApi } from '../../../data/http/operations.api';
import { Paged, ServerPager } from '../../../data/server-pager';
import { OPS_ERR_MESSAGES, isOpsConflict, opsErrorText } from '../../../data/http/operations.errors';
import { ChecklistItem, DefectStat, Inspection, QualityKpis, QualityQueueRow, defectsByItem, qualityKpis, stageAfter } from '../../../domain/quality/quality';
import { OrdersFacade } from '../orders/orders.facade';

const HTTP = DATA_MODE === 'http';

/**
 * Inspections. mock: the localStorage repository; recording saves the inspection and moves the order with the domain rule (`stageAfter`).
 * http: the history is SERVER paged (`historyPager`: GET /inspections page by page, `total` drives the paginator, no cap; immutable rows), the waiting list is `GET /quality/queue`, the checklist of an order is
 * `GET /quality/checklist?orderId=`, and recording is ONE `POST /inspections` whose answer carries the order's new stage/status/version
 * (applied to the orders facade: no separate stage write).
 * The KPIs (first-pass yield, rejects, reworks) and the defect Pareto are `GET /insights/quality` in http (the server aggregates; the history table only holds the latest rows).
 */
@Injectable({ providedIn: 'root' })
export class QualityFacade extends EntityStore<Inspection> {
  private readonly api = HTTP ? inject(OperationsApi) : null;
  private readonly insights = HTTP ? inject(InsightsApi) : null;
  private readonly orders = inject(OrdersFacade);
  private readonly i18n = inject(I18n);
  /** http: orders waiting for their inspection (stage 2, by due date) with their reject counts */
  readonly queue = signal<QualityQueueRow[]>([]);
  constructor() { super(inject(INSPECTIONS)); this.i18n.add(CRM_ERR_MESSAGES); this.i18n.add(OPS_ERR_MESSAGES); }
  /** the history table: one server page at a time (http) / an in-memory slice of the stored inspections (mock), newest first */
  readonly historyPager = new ServerPager<Inspection, InspectionQuery>((q, page, size) => this.fetchHistory(q, page, size), {}, { pageSize: 10 });
  /** the rows of the current history page */
  readonly history = this.historyPager.rows;
  private async fetchHistory(q: InspectionQuery, page: number, size: number): Promise<Paged<Inspection>> {
    if (this.api) return this.api.listInspections(q, page, size);
    await super.load();
    const all = this.items().filter((i) => (!q.outcome || i.outcome === q.outcome) && (!q.orderId || i.orderId === q.orderId))
      .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
    return { items: all.slice((page - 1) * size, page * size), total: all.length };
  }
  /** the quality screen opens: first history page (idempotent; later changes go through `historyPager`) */
  override async load(): Promise<void> {
    if (!this.historyPager.loadedOnce()) await this.historyPager.reload();
    this.loaded.set(true);
  }
  private historyChanged(): void { if (this.historyPager.loadedOnce()) void this.historyPager.reload(); }
  /** re-reads the CURRENT history page (live events, after a recorded inspection) */
  override async refresh(): Promise<void> {
    if (!this.api) await super.refresh();
    if (this.historyPager.loadedOnce()) await this.historyPager.reload();
    this.loaded.set(true);
  }
  /** http: GET /insights/quality (KPIs + Pareto over all history, or a `from`/`to` range) */
  private readonly report = signal<QualityReport | null>(null);
  readonly kpis = computed<QualityKpis>(() => this.report()?.kpis ?? qualityKpis(this.items()));
  readonly defects = computed<DefectStat[]>(() => {
    const r = this.report();
    return r ? r.pareto.map((p) => ({ item: { id: p.itemCode, ar: p.ar, en: p.en, category: p.category }, count: p.count, pct: p.pct })) : defectsByItem(this.items());
  });

  /** http: re-reads the KPIs and the Pareto (an unchanged report answers 304); no-op in mock (derived from the list) */
  async refreshReport(from?: string, to?: string): Promise<void> {
    if (!this.insights) return;
    try { this.report.set(await this.insights.quality(from, to)); } catch { /* keep the numbers shown */ }
  }

  /** http: re-reads the waiting list (no-op in mock, the page derives it from the orders) */
  async refreshQueue(): Promise<void> {
    if (!this.api) return;
    try { this.queue.set(await this.api.qualityQueue()); } catch { /* keep the list shown */ }
  }
  /** http: the checklist the server builds for this order (general items + its door types/materials); null in mock (the page uses `checklistFor`) */
  async checklist(orderId: string): Promise<ChecklistItem[] | null> { return this.api ? this.api.checklist(orderId) : null; }

  /** records the inspection: mock = save + move the order; http = ONE POST, then the order state it answers is applied to the orders facade */
  async record(insp: Inspection): Promise<Inspection> {
    const api = this.api;
    if (!api) {
      const saved = await super.save(insp);
      const o = this.orders.byId(insp.orderId);
      if (o) await this.orders.setStage(o, stageAfter(insp.outcome));
      this.historyChanged();
      return saved;
    }
    let r;
    try { r = await api.recordInspection(insp); } catch (e) { await this.recover(e); throw e; }
    this.upsertLocal(r.inspection);
    this.orders.applyState(r.order);
    await Promise.all([this.refreshQueue(), this.refreshReport(), this.historyPager.loadedOnce() ? this.historyPager.reload() : undefined]);
    return r.inspection;
  }

  /** the (ar/en) words of an API failure, for the toast */
  errorText(e: unknown): string { return opsErrorText(e, this.i18n); }
  /** the order is no longer in the quality stage (or gone): re-read the waiting list and the orders */
  private async recover(e: unknown): Promise<void> {
    if (!isOpsConflict(e)) return;
    await Promise.all([this.refreshQueue(), this.orders.refresh().catch(() => undefined)]);
  }
}
