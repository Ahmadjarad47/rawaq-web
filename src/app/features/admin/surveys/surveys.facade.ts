import { Injectable, computed, inject, signal } from '@angular/core';
import { AuthService } from '../../../core/auth/auth.service';
import { I18n } from '../../../core/i18n/i18n.service';
import { DATA_MODE } from '../../../data/data.config';
import { CRM_ERR_MESSAGES } from '../../../data/http/crm.errors';
import { OperationsApi } from '../../../data/http/operations.api';
import { SurveyAction, SurveysApi } from '../../../data/http/surveys.api';
import { SRV_ERR_MESSAGES, isSurveyConflict, srvErrorText } from '../../../data/http/surveys.errors';
import { ConvertedSurvey } from '../../../data/http/surveys.mapper';
import { ServerPager } from '../../../data/server-pager';
import { Team } from '../../../domain/delivery/delivery';
import { Survey, SurveyCounts, SurveyDraft, SurveyRow, SurveyStatus } from '../../../domain/surveys/survey';

const HTTP = DATA_MODE === 'http';

/** what the list sends: the status tab, the team, the visit dates, the search text and the API sort (`visit|newest`) */
export interface SurveyPageQuery { status: SurveyStatus | 'all'; teamId: string; from: string; to: string; q: string; sort: 'visit' | 'newest' }

/**
 * Site surveys (spec 21). The demo builds have no backend (`available` false): the screens say so. http: the list is SERVER paged (`pager`, counters are `GET /surveys/counts`);
 * the editor reads one survey with its ETag and every command (save, submit, reopen, cancel, convert, delete) carries `If-Match`. A 412/409/404 re-reads the survey and the list.
 */
@Injectable({ providedIn: 'root' })
export class SurveysFacade {
  private readonly api = HTTP ? inject(SurveysApi) : null;
  private readonly ops = HTTP ? inject(OperationsApi) : null;
  private readonly i18n = inject(I18n);
  private readonly auth = inject(AuthService);
  /** false in the demo / share builds (no backend) */
  readonly available = HTTP;
  readonly counts = signal<SurveyCounts | null>(null);
  readonly teams = signal<Team[]>([]);
  readonly loaded = signal(false);
  readonly summary = computed(() => this.counts() ?? { all: 0, draft: 0, submitted: 0, converted: 0, cancelled: 0, today: 0 });

  readonly pager = new ServerPager<SurveyRow, SurveyPageQuery>(
    async (q, page, size) => this.api ? this.api.list({ status: q.status, teamId: q.teamId || undefined, from: q.from || undefined, to: q.to || undefined, q: q.q, sort: q.sort }, page, size) : { items: [], total: 0 },
    { status: 'all', teamId: '', from: '', to: '', q: '', sort: 'visit' },
    { pageSize: 10 },
  );

  constructor() { this.i18n.add(CRM_ERR_MESSAGES); this.i18n.add(SRV_ERR_MESSAGES); }

  /** the list screen opens: first page + counters + the teams of the filter */
  async openList(): Promise<void> {
    if (!this.api) { this.loaded.set(true); return; }
    await Promise.all([this.pager.reload(), this.refreshCounts().catch(() => undefined), this.loadTeams()]);
    this.loaded.set(true);
  }
  /** live event / after a write */
  async refresh(): Promise<void> { await Promise.all([this.pager.reload(), this.refreshCounts().catch(() => undefined)]); }
  async refreshCounts(): Promise<void> { if (this.api) this.counts.set(await this.api.counts()); }
  async loadTeams(): Promise<void> {
    // the API lists teams for delivery.view only: other roles keep the filter without teams instead of a 403 on every visit
    if (!this.ops || this.teams().length || !this.auth.can('delivery.view')) return;
    try { this.teams.set((await this.ops.listTeams()).filter((t) => t.active !== false)); } catch { /* the team list is optional: the form still works without it */ }
  }

  detail(id: string): Promise<Survey> { return this.need().detail(id); }
  /** POST for a new survey (idempotent by its client id), PUT with the survey's ETag otherwise */
  async save(current: Survey | null, d: SurveyDraft): Promise<Survey> {
    const api = this.need();
    const s = current ? await api.update(current, d) : await api.create(d);
    void this.refresh();
    return s;
  }
  async act(s: Survey, action: SurveyAction): Promise<Survey> { const r = await this.need().act(s, action); void this.refresh(); return r; }
  async convert(s: Survey): Promise<ConvertedSurvey> { const r = await this.need().convert(s); void this.refresh(); return r; }
  async remove(s: Survey): Promise<void> { await this.need().remove(s); void this.refresh(); }
  openSheet(s: Survey): Promise<'opened' | 'downloaded'> { return this.need().openSheet(s, this.i18n.lang() === 'en' ? 'en' : 'ar'); }

  errorText(e: unknown): string { return srvErrorText(e, this.i18n); }
  /** after a conflict the survey and the lists are stale */
  isConflict = isSurveyConflict;

  private need(): SurveysApi { if (!this.api) throw new Error('Surveys need the server'); return this.api; }
}
