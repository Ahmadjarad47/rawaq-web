import { Injectable, inject } from '@angular/core';
import { Survey, SurveyDraft, SurveyRow } from '../../domain/surveys/survey';
import { Agenda, AgendaItem, FieldNote, TechJob, TechJobStatus, TechMe, TechVisit } from '../../domain/tech/tech';
import { ApiClient } from './api-client';
import { SurveyDto, SurveyListDto, surveyBody, surveyFromDto, surveyRowFromDto } from './surveys.mapper';

/** a wire version (number in JSON) as the string the screens keep */
type Wire<T> = Omit<T, 'version'> & { version: number | string };
const ver = <T extends { version: string }>(d: Wire<T>, etag?: string | null): T => ({ ...d, version: etag ?? String(d.version) }) as T;

export interface AgendaDto { date: string; from: string; to: string; today: Wire<AgendaItem>[]; upcoming: Wire<AgendaItem>[]; recent: Wire<AgendaItem>[] }

export const agendaFromDto = (d: AgendaDto): Agenda => ({
  date: d.date, from: d.from, to: d.to, today: d.today.map((i) => ver<AgendaItem>(i)), upcoming: d.upcoming.map((i) => ver<AgendaItem>(i)), recent: d.recent.map((i) => ver<AgendaItem>(i)),
});
export const techJobFromDto = (d: Wire<TechJob>, etag?: string | null): TechJob => ({ ...ver<TechJob>(d, etag), fieldNotes: d.fieldNotes ?? [], doors: d.doors ?? [] });
export const techVisitFromDto = (d: Wire<TechVisit>, etag?: string | null): TechVisit => ({ ...ver<TechVisit>(d, etag), fieldNotes: d.fieldNotes ?? [] });

/** the `Idempotency-Key` header of a write (the outbox entry id, the same on every replay) */
const keyed = (key?: string): Record<string, string> | undefined => (key ? { 'Idempotency-Key': key } : undefined);
const id = (s: string): string => encodeURIComponent(s);

/**
 * `/api/v1/tech/*` (docs/modules/17-technician-app.md section 5): the technician's own teams only (another team's job is a 404). Every write takes an optional `Idempotency-Key`
 * (a replay answers 200 with the current state and changes nothing) and the versioned ones `If-Match`.
 */
@Injectable({ providedIn: 'root' })
export class TechApi {
  private readonly api = inject(ApiClient);

  me(): Promise<TechMe> { return this.api.get<TechMe>('/tech/me'); }
  async agenda(): Promise<Agenda> { return agendaFromDto(await this.api.get<AgendaDto>('/tech/agenda')); }

  async job(jobId: string): Promise<TechJob> {
    const r = await this.api.request<Wire<TechJob>>('GET', `/tech/jobs/${id(jobId)}`);
    return techJobFromDto(r.body, r.etag);
  }
  async jobStatus(jobId: string, status: TechJobStatus, version: string, key?: string): Promise<TechJob> {
    const r = await this.api.request<Wire<TechJob>>('POST', `/tech/jobs/${id(jobId)}/status`, { body: { status }, ifMatch: version, headers: keyed(key) });
    return techJobFromDto(r.body, r.etag);
  }
  jobNote(jobId: string, text: string, key?: string): Promise<FieldNote> {
    return this.api.post<FieldNote>(`/tech/jobs/${id(jobId)}/notes`, { text: text.trim() }, { headers: keyed(key) });
  }

  async visit(visitId: string): Promise<TechVisit> {
    const r = await this.api.request<Wire<TechVisit>>('GET', `/tech/visits/${id(visitId)}`);
    return techVisitFromDto(r.body, r.etag);
  }
  async visitDone(visitId: string, resolutionNote: string, chargeAmount: number | null, version: string, key?: string): Promise<TechVisit> {
    const r = await this.api.request<Wire<TechVisit>>('POST', `/tech/visits/${id(visitId)}/done`, {
      body: { resolutionNote: resolutionNote.trim(), chargeAmount }, ifMatch: version, headers: keyed(key),
    });
    return techVisitFromDto(r.body, r.etag);
  }
  visitNote(visitId: string, text: string, key?: string): Promise<FieldNote> {
    return this.api.post<FieldNote>(`/tech/visits/${id(visitId)}/notes`, { text: text.trim() }, { headers: keyed(key) });
  }

  async surveys(): Promise<SurveyRow[]> { return (await this.api.get<{ items: SurveyListDto[] }>('/tech/surveys')).items.map(surveyRowFromDto); }
  async survey(surveyId: string): Promise<Survey> {
    const r = await this.api.request<SurveyDto>('GET', `/tech/surveys/${id(surveyId)}`);
    return surveyFromDto(r.body, r.etag);
  }
  /** idempotent by the draft's client id (spec 21 R4): 201 the first time, 200 with the same survey after */
  async createSurvey(d: SurveyDraft): Promise<Survey> {
    const r = await this.api.request<SurveyDto>('POST', '/tech/surveys', { body: surveyBody(d) });
    return surveyFromDto(r.body, r.etag);
  }
  async updateSurvey(surveyId: string, version: string, d: SurveyDraft, key?: string): Promise<Survey> {
    const r = await this.api.request<SurveyDto>('PUT', `/tech/surveys/${id(surveyId)}`, { body: surveyBody(d), ifMatch: version, headers: keyed(key) });
    return surveyFromDto(r.body, r.etag);
  }
  async submitSurvey(surveyId: string, version: string, key?: string): Promise<Survey> {
    const r = await this.api.request<SurveyDto>('POST', `/tech/surveys/${id(surveyId)}/submit`, { ifMatch: version, headers: keyed(key) });
    return surveyFromDto(r.body, r.etag);
  }
}
