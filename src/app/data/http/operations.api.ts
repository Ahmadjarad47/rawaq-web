import { Injectable, inject } from '@angular/core';
import { Job, JobStatus, Team, ToScheduleRow } from '../../domain/delivery/delivery';
import { Station } from '../../domain/production/production';
import { ChecklistItem, Inspection, Outcome, QualityQueueRow } from '../../domain/quality/quality';
import { ApiClient, QueryParams } from './api-client';
import { PagedList } from './http-repository';
import {
  ChecklistItemDto, InspectionDto, JobDto, JobStatusDto, JobStatusResult, ProductionLoadDto, ProductionPlan, ProductionQueueDto, QualityQueueRowDto, ReadyRowDto,
  RecordInspectionDto, RecordInspectionResult, StationDto, TeamDto,
  checklistItemFromDto, inspectionFromDto, inspectionToBody, jobFromDto, jobStatusToApi, jobToCreateBody, jobToUpdateBody, orderStateFromDto, planFromDto,
  qualityQueueRowFromDto, readyRowFromDto, stationFromDto, stationToBody, teamFromDto, teamToBody,
} from './operations.mapper';

export interface InspectionQuery { orderId?: string; outcome?: Outcome; from?: string; to?: string }
/** `week` (any day of it: the API answers Sunday..Saturday) or `from`+`to` (at most 62 days); neither = the current week */
export interface JobQuery { week?: string; from?: string; to?: string; teamId?: string; status?: JobStatus; orderId?: string }

const MAX_PAGES = 1000;

/** operations endpoints (docs/modules/08-operations.md): stations + production load/queue, quality, delivery teams and jobs; every write answers the full entity + ETag */
@Injectable({ providedIn: 'root' })
export class OperationsApi {
  private readonly api = inject(ApiClient);

  // ---- production ----
  async listStations(): Promise<Station[]> { return (await this.api.get<StationDto[]>('/stations')).map((d) => stationFromDto(d)); }
  async createStation(s: Station): Promise<Station> { const r = await this.api.request<StationDto>('POST', '/stations', { body: stationToBody(s) }); return stationFromDto(r.body, r.etag); }
  async updateStation(s: Station): Promise<Station> {
    const r = await this.api.request<StationDto>('PUT', `/stations/${s.id}`, { body: stationToBody(s), ifMatch: s.version });
    return stationFromDto(r.body, r.etag);
  }
  removeStation(s: Station): Promise<void> { return this.api.delete(`/stations/${s.id}`, { ifMatch: s.version }); }
  /** the day grid (`days` working days from `from`, today by default) + the due-date queue: both are the server's computation */
  async plan(days = 14, from?: string): Promise<ProductionPlan> {
    const [load, queue] = await Promise.all([
      this.api.get<ProductionLoadDto>('/production/load', { from, days }),
      this.api.get<ProductionQueueDto>('/production/queue'),
    ]);
    return planFromDto(load, queue);
  }

  // ---- quality ----
  async qualityQueue(): Promise<QualityQueueRow[]> { return (await this.api.get<QualityQueueRowDto[]>('/quality/queue')).map(qualityQueueRowFromDto); }
  async checklist(orderId: string): Promise<ChecklistItem[]> { return (await this.api.get<ChecklistItemDto[]>('/quality/checklist', { orderId })).map(checklistItemFromDto); }
  /** every page of the history (newest first); `include=results` brings the checked items so the defect statistics need no per-inspection read */
  async listInspections(f: InspectionQuery = {}): Promise<Inspection[]> {
    const out: Inspection[] = [];
    for (let page = 1; page < MAX_PAGES; page++) {
      const r = await this.api.get<PagedList<InspectionDto>>('/inspections', { ...f, include: 'results', page, pageSize: 200 });
      out.push(...r.items.map((d) => inspectionFromDto(d)));
      if (!r.items.length || out.length >= r.total) break;
    }
    return out;
  }
  /** the newest `limit` inspections (one page, no results: the history table needs the row only; the KPIs and the Pareto come from `/insights/quality`) */
  async latestInspections(limit = 100): Promise<Inspection[]> {
    const r = await this.api.get<PagedList<InspectionDto>>('/inspections', { page: 1, pageSize: limit });
    return r.items.map((d) => inspectionFromDto(d));
  }
  async getInspection(id: string): Promise<Inspection> { const r = await this.api.request<InspectionDto>('GET', `/inspections/${encodeURIComponent(id)}`); return inspectionFromDto(r.body, r.etag); }
  /** ONE command: the server saves the inspection and moves the order (pass 3, rework 1, reject 2) in the same transaction and answers with both */
  async recordInspection(i: Inspection): Promise<RecordInspectionResult> {
    const r = await this.api.request<RecordInspectionDto>('POST', '/inspections', { body: inspectionToBody(i) });
    return { inspection: inspectionFromDto(r.body.inspection, r.etag), order: orderStateFromDto(r.body.order) };
  }

  // ---- delivery: teams ----
  async listTeams(): Promise<Team[]> { return (await this.api.get<TeamDto[]>('/teams')).map((d) => teamFromDto(d)); }
  async createTeam(t: Team): Promise<Team> { const r = await this.api.request<TeamDto>('POST', '/teams', { body: teamToBody(t) }); return teamFromDto(r.body, r.etag); }
  async updateTeam(t: Team): Promise<Team> { const r = await this.api.request<TeamDto>('PUT', `/teams/${t.id}`, { body: teamToBody(t), ifMatch: t.version }); return teamFromDto(r.body, r.etag); }
  removeTeam(t: Team): Promise<void> { return this.api.delete(`/teams/${t.id}`, { ifMatch: t.version }); }

  // ---- delivery: jobs ----
  async readyToSchedule(): Promise<ToScheduleRow[]> { return (await this.api.get<ReadyRowDto[]>('/jobs/ready-to-schedule')).map(readyRowFromDto); }
  async listJobs(f: JobQuery = {}): Promise<Job[]> { return (await this.api.get<JobDto[]>('/jobs', f as QueryParams)).map((d) => jobFromDto(d)); }
  async createJob(j: Job): Promise<Job> { const r = await this.api.request<JobDto>('POST', '/jobs', { body: jobToCreateBody(j) }); return jobFromDto(r.body, r.etag); }
  async updateJob(j: Job): Promise<Job> { const r = await this.api.request<JobDto>('PUT', `/jobs/${j.id}`, { body: jobToUpdateBody(j), ifMatch: j.version }); return jobFromDto(r.body, r.etag); }
  /** answers the job and, when the status moved the order to another stage, the order's new state (null otherwise) */
  async setJobStatus(j: Job, status: JobStatus): Promise<JobStatusResult> {
    const r = await this.api.request<JobStatusDto>('POST', `/jobs/${j.id}/status`, { body: { status: jobStatusToApi(status) }, ifMatch: j.version });
    return { job: jobFromDto(r.body.job, r.etag), order: r.body.order ? orderStateFromDto(r.body.order) : null };
  }
  removeJob(j: Job): Promise<void> { return this.api.delete(`/jobs/${j.id}`, { ifMatch: j.version }); }
}

