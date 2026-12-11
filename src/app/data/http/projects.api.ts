import { Injectable, inject } from '@angular/core';
import { ContractorPrice, ContractorTerms, PriceHint, Project, ProjectDraft, ProjectStatus, Statement } from '../../domain/projects/project';
import { ApiClient, QueryParams } from './api-client';
import { DocumentService } from './document.service';
import { PagedList } from './http-repository';
import { Paged } from '../server-pager';
import {
  ContractorDto, PriceCheckLineDto, ProjectDto, ProjectListDto, StatementDto, priceFromDto, priceHintFromDto, projectFromDto, projectStatusToApi, projectToBody, statementFromDto, termsFromDto,
} from './projects.mapper';

export interface ProjectQuery { customerId?: string; status?: ProjectStatus | 'all'; q?: string; sort?: 'newest' | 'name' | 'due' }
/** the statement filters: the period (ISO dates, the server defaults to the last 12 months) and an optional project */
export interface StatementQuery { from?: string; to?: string; projectId?: string }
export interface PriceCheckLine { productId: string; width: number; height: number; qty: number; accessoryIds?: string[] }

/** contract project endpoints (docs/modules/20-projects.md): every write answers the full project + ETag */
@Injectable({ providedIn: 'root' })
export class ProjectsApi {
  private readonly api = inject(ApiClient);
  private readonly docs = inject(DocumentService);

  /** ONE server page of projects with their money figures */
  async list(f: ProjectQuery, page = 1, pageSize = 200): Promise<Paged<Project>> {
    const r = await this.api.get<PagedList<ProjectListDto>>('/contract-projects', {
      customerId: f.customerId, status: f.status && f.status !== 'all' ? projectStatusToApi(f.status) : 'all', q: f.q?.trim() || undefined, sort: f.sort ?? 'newest', page, pageSize,
    });
    return { items: r.items.map((d) => projectFromDto(d)), total: r.total };
  }
  detail(id: string): Promise<Project> { return this.read('GET', `/contract-projects/${encodeURIComponent(id)}`); }
  create(d: ProjectDraft): Promise<Project> { return this.read('POST', '/contract-projects', { body: projectToBody(d) }); }
  update(p: Project, d: ProjectDraft): Promise<Project> { return this.read('PUT', `/contract-projects/${p.id}`, { body: projectToBody(d), ifMatch: p.version }); }
  handover(p: Project, on: string): Promise<Project> { return this.read('POST', `/contract-projects/${p.id}/handover`, { body: { on }, ifMatch: p.version }); }
  releaseRetention(p: Project, on: string, early: boolean): Promise<Project> { return this.read('POST', `/contract-projects/${p.id}/release-retention`, { body: { on, early }, ifMatch: p.version }); }
  close(p: Project): Promise<Project> { return this.read('POST', `/contract-projects/${p.id}/close`, { ifMatch: p.version }); }
  reopen(p: Project): Promise<Project> { return this.read('POST', `/contract-projects/${p.id}/reopen`, { ifMatch: p.version }); }
  async remove(p: Project): Promise<void> { await this.api.delete(`/contract-projects/${p.id}`, { ifMatch: p.version }); }

  /* ---------- the contractor of a customer ---------- */
  /** the terms (null until saved) and the fixed prices */
  async contractor(customerId: string): Promise<{ terms: ContractorTerms | null; prices: ContractorPrice[] }> {
    const r = await this.api.request<ContractorDto>('GET', `/customers/${encodeURIComponent(customerId)}/contractor`);
    return { terms: r.body.terms ? termsFromDto(r.body.terms, r.etag) : null, prices: r.body.prices.map(priceFromDto) };
  }
  /** first save: no version; after that `If-Match` = the terms' version */
  async saveTerms(customerId: string, t: Omit<ContractorTerms, 'version'>, version?: string): Promise<ContractorTerms> {
    const r = await this.api.request<{ discountPercent: number; defaultRetentionPercent: number; paymentTermsDays: number; notes?: string | null; version: number | string }>(
      'PUT', `/customers/${encodeURIComponent(customerId)}/contractor/terms`,
      { body: { discountPercent: t.discountPercent, defaultRetentionPercent: t.defaultRetentionPercent, paymentTermsDays: t.paymentTermsDays, notes: t.notes?.trim() || null }, ifMatch: version },
    );
    return termsFromDto(r.body, r.etag);
  }
  /** replaces the whole fixed price list; `If-Match` = the terms' version (a customer with no terms yet gets default ones) */
  async savePrices(customerId: string, prices: { productId: string; unitPrice: number }[], version?: string): Promise<{ terms: ContractorTerms | null; prices: ContractorPrice[] }> {
    const r = await this.api.request<ContractorDto>('PUT', `/customers/${encodeURIComponent(customerId)}/contractor/prices`, { body: { prices }, ifMatch: version });
    return { terms: r.body.terms ? termsFromDto(r.body.terms, r.etag) : null, prices: r.body.prices.map(priceFromDto) };
  }
  /** the server's price of door lines for a customer; `catalogPrice` (by product id) turns a general discount into its percent */
  async priceCheck(customerId: string, lines: PriceCheckLine[], catalogPrice: (productId: string) => number): Promise<PriceHint[]> {
    const r = await this.api.post<{ lines: PriceCheckLineDto[] }>(`/customers/${encodeURIComponent(customerId)}/price-check`, { lines });
    return r.lines.map((l) => priceHintFromDto(l, catalogPrice(l.productId)));
  }

  /* ---------- the account statement ---------- */
  async statement(customerId: string, q: StatementQuery): Promise<Statement> {
    return statementFromDto(await this.api.get<StatementDto>(`/customers/${encodeURIComponent(customerId)}/statement`, { ...q } as QueryParams));
  }
  statementPdf(customerId: string, q: StatementQuery, lang: string): Promise<'opened' | 'downloaded'> {
    return this.docs.openPdf(`/customers/${encodeURIComponent(customerId)}/statement.pdf`, { ...q, lang }, 'statement.pdf');
  }
  statementXlsx(customerId: string, q: StatementQuery): Promise<string> {
    return this.docs.download(`/customers/${encodeURIComponent(customerId)}/statement.xlsx`, { ...q }, 'statement.xlsx');
  }

  private async read(method: string, path: string, o: { body?: unknown; ifMatch?: string } = {}): Promise<Project> {
    const r = await this.api.request<ProjectDto>(method, path, o);
    return projectFromDto(r.body, r.etag);
  }
}
