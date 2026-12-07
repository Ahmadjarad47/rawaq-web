import { Injectable, computed, inject, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { DATA_MODE } from '../../../data/data.config';
import { STATIONS } from '../../../data/ports/production.tokens';
import { EntityStore } from '../../../data/entity-store';
import { CRM_ERR_MESSAGES } from '../../../data/http/crm.errors';
import { OperationsApi } from '../../../data/http/operations.api';
import { OPS_ERR_MESSAGES, isOpsConflict, opsErrorText } from '../../../data/http/operations.errors';
import { ProductionPlan } from '../../../data/http/operations.mapper';
import { Station, dailyCapacity } from '../../../domain/production/production';

const HTTP = DATA_MODE === 'http';
/** working days the load grid shows */
export const LOAD_DAYS = 14;

/**
 * Stations and the production plan. mock: the localStorage repository, the page computes load/queue from the orders (`domain/production`).
 * http: stations are commands (POST/PUT/DELETE with If-Match, the answer replaces the stored one) and the load grid + queue are the server's computation
 * (`GET /production/load` + `/production/queue`, working days from the settings), re-read after anything that changes capacity or order stages.
 */
@Injectable({ providedIn: 'root' })
export class ProductionFacade extends EntityStore<Station> {
  private readonly api = HTTP ? inject(OperationsApi) : null;
  private readonly i18n = inject(I18n);
  /** http: the server's load grid + queue (null until read, always null in mock) */
  readonly plan = signal<ProductionPlan | null>(null);
  constructor() { super(inject(STATIONS)); this.i18n.add(CRM_ERR_MESSAGES); this.i18n.add(OPS_ERR_MESSAGES); }
  /** display order (cutting to packing): the server's `sortOrder`, else the seed id order */
  readonly stations = computed(() => [...this.items()].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.id.localeCompare(b.id)));
  /** doors/day the whole line can finish (slowest active station): the server's figure once the plan is read */
  readonly capacity = computed(() => this.plan()?.capacity ?? dailyCapacity(this.items()));

  /** http: re-reads load + queue (no-op in mock, the page computes them); failures keep the previous plan */
  async refreshPlan(): Promise<void> {
    if (!this.api) return;
    try { this.plan.set(await this.api.plan(LOAD_DAYS)); } catch { /* keep what is shown; the next refresh retries */ }
  }

  /** a new station (no server version yet) is POSTed, an existing one PUT with If-Match; the plan is re-read (capacity changed) */
  async saveStation(s: Station): Promise<Station> {
    const api = this.api;
    if (!api) return super.save(s);
    const isNew = s.version === undefined;
    let saved: Station;
    try { saved = isNew ? await api.createStation(s) : await api.updateStation(s); } catch (e) { await this.recover(e); throw e; }
    if (isNew) this.removeLocal(s.id);
    this.upsertLocal(saved);
    await this.refreshPlan();
    return saved;
  }
  async removeStation(s: Station): Promise<void> {
    const api = this.api;
    if (!api) return super.remove(s.id);
    try { await api.removeStation(s); } catch (e) { await this.recover(e); throw e; }
    this.removeLocal(s.id);
    await this.refreshPlan();
  }

  /** the (ar/en) words of an API failure, for the toast */
  errorText(e: unknown): string { return opsErrorText(e, this.i18n); }
  /** a stale/conflicting write means our rows are stale: re-read them and the plan */
  private async recover(e: unknown): Promise<void> {
    if (!isOpsConflict(e)) return;
    await this.refresh().catch(() => undefined);
    await this.refreshPlan();
  }
}
