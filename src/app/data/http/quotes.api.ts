import { Injectable, inject } from '@angular/core';
import { Quote, QuoteStatus } from '../../domain/quotes/quote';
import { ApiClient } from './api-client';
import { PagedList } from './http-repository';
import { Paged } from '../server-pager';
import {
  ConvertDto, NewQuoteInput, PublicQuoteDto, QuoteCountsDto, QuoteDto, QuoteListDto, publicQuoteBody, quoteFromDto, quoteFromPublicDto,
} from './quotes.mapper';

export type QuoteCounts = QuoteCountsDto;
/** the list filters of `GET /quotes` (`sort`: newest|total|eta) */
export interface QuoteQuery { status?: QuoteStatus | 'all'; source?: string; q?: string; from?: string; to?: string; sort?: 'newest' | 'total' | 'eta' }
export interface Converted { quoteId: string; quoteNo: string; orderId: string; orderNo: string; customerId: string; customerCreated: boolean; quoteVersion: string }

/** quote endpoints (docs/modules/05-quotes.md): the anonymous submit and the admin queries/commands */
@Injectable({ providedIn: 'root' })
export class QuotesApi {
  private readonly api = inject(ApiClient);

  /** ONE server page of quotes (`GET /quotes`; list rows carry no lines, open one with `detail()`); `total` = the quotes that match the filters */
  async list(f: QuoteQuery, page: number, pageSize: number): Promise<Paged<Quote>> {
    const r = await this.api.get<PagedList<QuoteListDto>>('/quotes', {
      status: f.status && f.status !== 'all' ? f.status : 'all', source: f.source || undefined, q: f.q?.trim() || undefined, from: f.from, to: f.to,
      sort: f.sort ?? 'newest', page, pageSize: Math.min(pageSize, 200),
    });
    return { items: r.items.map(quoteFromDto), total: r.total };
  }
  counts(): Promise<QuoteCounts> { return this.api.get<QuoteCountsDto>('/quotes/counts'); }
  async detail(id: string): Promise<Quote> {
    const r = await this.api.request<QuoteDto>('GET', `/quotes/${encodeURIComponent(id)}`);
    const q = quoteFromDto(r.body);
    return r.etag ? { ...q, version: r.etag } : q;
  }
  async setStatus(q: Quote, status: QuoteStatus): Promise<Quote> {
    const r = await this.api.request<QuoteDto>('PATCH', `/quotes/${q.id}/status`, { body: { status }, ifMatch: q.version });
    const out = quoteFromDto(r.body);
    return r.etag ? { ...out, version: r.etag } : out;
  }
  async remove(q: Quote): Promise<void> { await this.api.delete(`/quotes/${q.id}`, { ifMatch: q.version }); }
  /** POST /quotes/{id}/convert (orders.create, If-Match = the quote's version); errors: 409 Quote.AlreadyConverted, 422 Quote.NoLines / Quote.ProductMissing */
  async convert(q: Quote): Promise<Converted> {
    const r = await this.api.request<ConvertDto>('POST', `/quotes/${q.id}/convert`, { ifMatch: q.version });
    const d = r.body;
    return {
      quoteId: d.quoteId, quoteNo: d.quoteNo, orderId: d.orderId, orderNo: d.orderNo, customerId: d.customerId, customerCreated: d.customerCreated,
      quoteVersion: r.etag ?? String(d.quoteVersion),
    };
  }

  /** anonymous: 201 -> the priced quote, 204 (honeypot) -> null. Errors surface as ApiError (422 Quote.*, 429, 400 per field) */
  async createPublic(q: NewQuoteInput, accessoryIds?: (lineIndex: number) => string[]): Promise<Quote | null> {
    const r = await this.api.request<PublicQuoteDto | null>('POST', '/public/quotes', { body: publicQuoteBody(q, accessoryIds) });
    return r.status === 201 && r.body ? quoteFromPublicDto(r.body, q) : null;
  }
}
