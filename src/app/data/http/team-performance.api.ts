import { Injectable, inject } from '@angular/core';
import { TeamJobItem, TeamKindFilter, TeamPerformanceReport, TeamPerformanceRow, TeamPerformanceTotal } from '../../domain/delivery/team-performance';
import { ApiClient } from './api-client';
import { DocumentService } from './document.service';
import { PagedList } from './http-repository';

/** the optional parts of a row are `null` when absent; a decimal may arrive as a numeric string */
const num = (v: number | string | null | undefined): number | null => (v === null || v === undefined || v === '' ? null : Number(v));
const rowFromDto = (d: TeamPerformanceRow): TeamPerformanceRow => ({
  ...d, nameEn: d.nameEn ?? null, members: d.members ?? [], onTimePct: num(d.onTimePct), perWorkDay: num(d.perWorkDay),
  tickets: d.tickets ?? null, rating: d.rating ? { avg: Number(d.rating.avg), count: d.rating.count } : null, commission: num(d.commission),
});
const totalFromDto = (d: TeamPerformanceTotal): TeamPerformanceTotal => ({
  ...d, onTimePct: num(d.onTimePct), perWorkDay: num(d.perWorkDay), tickets: d.tickets ?? null,
  rating: d.rating ? { avg: Number(d.rating.avg), count: d.rating.count } : null, commission: num(d.commission),
});
export const reportFromDto = (d: TeamPerformanceReport): TeamPerformanceReport => ({
  ...d,
  teams: (d.teams ?? []).map(rowFromDto),
  totals: { all: totalFromDto(d.totals.all), delivery: totalFromDto(d.totals.delivery), installation: totalFromDto(d.totals.installation) },
});

/** Part 24 (docs/modules/24-team-performance.md): the team performance report, one team's jobs and the server export. Read only (delivery.view; the commission needs accounting.view too). */
@Injectable({ providedIn: 'root' })
export class TeamPerformanceApi {
  private readonly api = inject(ApiClient);
  private readonly docs = inject(DocumentService);

  /** the report of a period (400 `Report.RangeInvalid`); revalidated with its ETag (the server also caches it 10 minutes) */
  async report(o: { from: string; to: string; kind?: TeamKindFilter }): Promise<TeamPerformanceReport> {
    return reportFromDto(await this.api.getRevalidated<TeamPerformanceReport>('/insights/teams', { from: o.from, to: o.to, kind: o.kind || undefined }));
  }
  /** the jobs of one team in the period, newest first (404 `Team.NotFound`) */
  async teamJobs(teamId: string, o: { from: string; to: string; page?: number; pageSize?: number }): Promise<{ items: TeamJobItem[]; total: number }> {
    const r = await this.api.get<PagedList<TeamJobItem>>(`/insights/teams/${teamId}/jobs`, { from: o.from, to: o.to, page: o.page ?? 1, pageSize: o.pageSize ?? 25 });
    return { items: r.items, total: r.total };
  }
  /** the server file (Excel: the summary and the jobs sheets, or CSV) of the same period and kind; resolves the saved file name */
  export(o: { from: string; to: string; kind?: TeamKindFilter }, format: 'csv' | 'xlsx'): Promise<string> {
    return this.docs.download('/insights/teams/export', { from: o.from, to: o.to, kind: o.kind || undefined, format }, `team-performance.${format}`);
  }
}
