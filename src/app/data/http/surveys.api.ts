import { Injectable, inject } from '@angular/core';
import { Survey, SurveyCounts, SurveyDraft, SurveyRow, SurveyStatus } from '../../domain/surveys/survey';
import { Paged } from '../server-pager';
import { ApiClient } from './api-client';
import { DocumentService } from './document.service';
import { PagedList } from './http-repository';
import { ConvertSurveyDto, ConvertedSurvey, SurveyCountsDto, SurveyDto, SurveyListDto, surveyBody, surveyFromDto, surveyRowFromDto } from './surveys.mapper';

/** the list filters of `GET /surveys` (`sort`: visit|newest, dates are the visit date) */
export interface SurveyQuery { status?: SurveyStatus | 'all'; teamId?: string; customerId?: string; from?: string; to?: string; q?: string; sort?: 'visit' | 'newest' }
export type SurveyAction = 'submit' | 'reopen' | 'cancel';

/** survey endpoints (docs/modules/21-site-survey.md): quotes.view reads, quotes.edit writes; every change after the create carries `If-Match` */
@Injectable({ providedIn: 'root' })
export class SurveysApi {
  private readonly api = inject(ApiClient);
  private readonly documents = inject(DocumentService);

  async list(f: SurveyQuery, page: number, pageSize: number): Promise<Paged<SurveyRow>> {
    const r = await this.api.get<PagedList<SurveyListDto>>('/surveys', {
      status: f.status && f.status !== 'all' ? f.status : 'all', teamId: f.teamId || undefined, customerId: f.customerId || undefined, from: f.from || undefined, to: f.to || undefined,
      q: f.q?.trim() || undefined, sort: f.sort ?? 'visit', page, pageSize: Math.min(pageSize, 200),
    });
    return { items: r.items.map(surveyRowFromDto), total: r.total };
  }
  counts(): Promise<SurveyCounts> { return this.api.get<SurveyCountsDto>('/surveys/counts'); }

  async detail(id: string): Promise<Survey> {
    const r = await this.api.request<SurveyDto>('GET', `/surveys/${encodeURIComponent(id)}`);
    return surveyFromDto(r.body, r.etag);
  }
  /** 201 for a new survey, 200 for the one this device's client id already made (R4): the same survey either way */
  async create(d: SurveyDraft): Promise<Survey> {
    const r = await this.api.request<SurveyDto>('POST', '/surveys', { body: surveyBody(d) });
    return surveyFromDto(r.body, r.etag);
  }
  async update(s: Pick<Survey, 'id' | 'version'>, d: SurveyDraft): Promise<Survey> {
    const r = await this.api.request<SurveyDto>('PUT', `/surveys/${s.id}`, { body: surveyBody(d), ifMatch: s.version });
    return surveyFromDto(r.body, r.etag);
  }
  async act(s: Pick<Survey, 'id' | 'version'>, action: SurveyAction): Promise<Survey> {
    const r = await this.api.request<SurveyDto>('POST', `/surveys/${s.id}/${action}`, { ifMatch: s.version });
    return surveyFromDto(r.body, r.etag);
  }
  /** one transaction: the quotes (more than one when the survey has more than ten lines) and the survey `converted` */
  async convert(s: Pick<Survey, 'id' | 'version'>): Promise<ConvertedSurvey> {
    const r = await this.api.request<ConvertSurveyDto>('POST', `/surveys/${s.id}/convert`, { ifMatch: s.version });
    return { survey: surveyFromDto(r.body.survey, r.etag), quotes: r.body.quotes };
  }
  async remove(s: Pick<Survey, 'id' | 'version'>): Promise<void> { await this.api.delete(`/surveys/${s.id}`, { ifMatch: s.version }); }

  /** the survey sheet PDF in a new tab (no prices; a draft carries the draft mark) */
  openSheet(s: Pick<Survey, 'id' | 'no'>, lang: 'ar' | 'en'): Promise<'opened' | 'downloaded'> {
    return this.documents.openPdf(`/surveys/${s.id}/sheet.pdf`, { lang }, `${s.no}.pdf`);
  }
}
