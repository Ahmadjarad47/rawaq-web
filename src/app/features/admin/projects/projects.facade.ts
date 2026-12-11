import { Injectable, inject, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { DATA_MODE } from '../../../data/data.config';
import { ApiError } from '../../../data/http/api-client';
import { ProjectQuery, ProjectsApi } from '../../../data/http/projects.api';
import { Project } from '../../../domain/projects/project';
import { MESSAGES } from './projects.i18n';

/** the API's refusal (problem code, per-reason list of a refused close) in our words */
export function projectErrorText(e: unknown, i18n: I18n): string {
  const a = ApiError.from(e);
  if (a.status === 0) return i18n.t('documents.network');
  if (a.status === 403) return i18n.t('documents.forbidden');
  const body = (a.body ?? {}) as { reasons?: unknown };
  if (a.code === 'Project.CannotClose' && Array.isArray(body.reasons)) {
    return (body.reasons as string[]).map((r) => i18n.t('projects.reason.' + r)).join(' · ');
  }
  if (a.status === 412) return i18n.t('projects.problem.Concurrency.Stale');
  const key = 'projects.problem.' + a.code;
  const text = i18n.t(key);
  return text !== key ? text : a.detail || i18n.t('projects.problem.generic');
}

/**
 * Contract projects (http only: the demo builds have no backend). The list screen's working set is ONE server page (the API's 200 ceiling); the live `projects` event
 * re-reads it (`refresh`) and bumps `tick`, which the open project page watches to re-read its own detail.
 */
@Injectable({ providedIn: 'root' })
export class ProjectsFacade {
  private readonly api = inject(ProjectsApi);
  private readonly i18n = inject(I18n);
  readonly available = DATA_MODE === 'http';
  readonly items = signal<Project[]>([]);
  readonly total = signal(0);
  readonly loading = signal(false);
  readonly loaded = signal(false);
  readonly failed = signal(false);
  readonly query = signal<ProjectQuery>({ status: 'all', sort: 'newest' });
  /** bumped after every re-read (a live event, a command) so open pages re-read their detail */
  readonly tick = signal(0);

  constructor() { this.i18n.add(MESSAGES); }

  async load(): Promise<void> {
    if (!this.available) { this.loaded.set(true); return; }
    this.loading.set(true);
    try {
      const r = await this.api.list(this.query());
      this.items.set(r.items); this.total.set(r.total); this.failed.set(false); this.loaded.set(true);
    } catch { this.failed.set(true); } finally { this.loading.set(false); }
  }
  setQuery(patch: Partial<ProjectQuery>): Promise<void> { this.query.update((q) => ({ ...q, ...patch })); return this.load(); }
  /** the live-event path: re-read what the screen shows */
  async refresh(): Promise<void> { await this.load(); this.tick.update((n) => n + 1); }

  /** the projects of one customer a new order may join (not closed) */
  async openFor(customerId: string): Promise<Project[]> {
    if (!this.available) return [];
    const r = await this.api.list({ customerId, status: 'all', sort: 'newest' }, 1, 200);
    return r.items.filter((p) => p.status !== 'closed');
  }

  errorText(e: unknown): string { return projectErrorText(e, this.i18n); }
}
