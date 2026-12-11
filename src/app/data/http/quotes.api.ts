import { Injectable, inject } from '@angular/core';
import { Quote, QuoteStatus } from '../../domain/quotes/quote';
import { QuoteFollowUpFilter, WinLoss } from '../../domain/quotes/followup';
import { ApiClient } from './api-client';
import { PagedList } from './http-repository';
import { Paged } from '../server-pager';
import {
  ConvertDto, NewQuoteInput, PublicQuoteDto, QuoteCountsDto, QuoteDto, QuoteListDto, WinLossDto, publicQuoteBody, quoteFromDto, quoteFromPublicDto, winLossFromDto,
} from './quotes.mapper';

/** the tab counters and the follow-up counters (spec 22): `followUpDue` open quotes whose follow-up day has come, `expiring` ending within the settings window, `expired` past their validity */
export type QuoteCounts = Required<QuoteCountsDto>;
/** the list filters of `GET /quotes` (`sort`: newest|total|eta; `followUp`: due|expiring|expired|none, open quotes only) */
export interface QuoteQuery { status?: QuoteStatus | 'all'; source?: string; q?: string; from?: string; to?: string; sort?: 'newest' | 'total' | 'eta'; followUp?: QuoteFollowUpFilter }
export interface Converted { quoteId: string; quoteNo: string; orderId: string; orderNo: string; customerId: string; customerCreated: boolean; /** spec 22 R8: the quote was past its validity (the conversion went through) */ wasExpired: boolean; quoteVersion: string }
/** `POST /quotes/{id}/remind` answer (spec 22 R9): the queued message, its WhatsApp link and the reminders sent so far */
export interface Reminded { messageId: string; channel: string; status: string; waLink: string | null; remindersSent: number; version: string }

/** quote endpoints (docs/modules/05-quotes.md, 22-quote-followup.md): the anonymous submit and the admin queries/commands */
@Injectable({ providedIn: 'root' })
export class QuotesApi {
  private readonly api = inject(ApiClient);

  /** ONE server page of quotes (`GET /quotes`; list rows carry no lines, open one with `detail()`); `total` = the quotes that match the filters */
  async list(f: QuoteQuery, page: number, pageSize: number): Promise<Paged<Quote>> {
    const r = await this.api.get<PagedList<QuoteListDto>>('/quotes', {
      status: f.status && f.status !== 'all' ? f.status : 'all', source: f.source || undefined, q: f.q?.trim() || undefined, from: f.from, to: f.to,
      sort: f.sort ?? 'newest', followUp: f.followUp || undefined, page, pageSize: Math.min(pageSize, 200),
    });
    return { items: r.items.map(quoteFromDto), total: r.total };
  }
  async counts(): Promise<QuoteCounts> {
    const c = await this.api.get<QuoteCountsDto>('/quotes/counts');
    return { ...c, followUpDue: c.followUpDue ?? 0, expiring: c.expiring ?? 0, expired: c.expired ?? 0 };
  }
  private async write(method: 'PATCH' | 'POST', path: string, q: Quote, body?: unknown): Promise<Quote> {
    const r = await this.api.request<QuoteDto>(method, `/quotes/${q.id}/${path}`, { body, ifMatch: q.version });
    const out = quoteFromDto(r.body);
    return r.etag ? { ...out, version: r.etag } : out;
  }
  async detail(id: string): Promise<Quote> {
    const r = await this.api.request<QuoteDto>('GET', `/quotes/${encodeURIComponent(id)}`);
    const q = quoteFromDto(r.body);
    return r.etag ? { ...q, version: r.etag } : q;
  }
  /** `lost` needs `lostReason` (an active `lost-reason` code; 400 `Quote.LostReasonRequired`, 422 `Quote.LostReasonUnknown`) and may carry a note (up to 300) */
  setStatus(q: Quote, status: QuoteStatus, lost?: { reason: string; note?: string }): Promise<Quote> {
    return this.write('PATCH', 'status', q, { status, ...(lost ? { lostReason: lost.reason, lostNote: lost.note?.trim() || null } : {}) });
  }
  /** `POST /quotes/{id}/contact-log` (quotes.edit, If-Match): a contact on an open quote; 400 `Quote.FollowUpInvalid` (failedRules `nextFollowUp`, `note`), 409 `Quote.Closed` */
  logContact(q: Quote, note: string, nextFollowUp: string): Promise<Quote> {
    return this.write('POST', 'contact-log', q, { note: note.trim() || null, nextFollowUp: nextFollowUp || null });
  }
  /** `PATCH /quotes/{id}/follow-up`: only the fields given change; `followUpAt: null` clears the follow-up (400 `Quote.FollowUpInvalid` with `followUpAt` / `validUntil`) */
  updateFollowUp(q: Quote, change: { followUpAt?: string | null; validUntil?: string }): Promise<Quote> { return this.write('PATCH', 'follow-up', q, change); }
  /** `POST /quotes/{id}/remind`: queues the `quote-reminder` message (409 `Quote.Closed`, `Quote.ReminderLimit`, `Message.TemplateInactive`; 422 `Message.InvalidPhone`) */
  async remind(q: Quote, lang?: 'ar' | 'en'): Promise<Reminded> {
    const r = await this.api.request<Omit<Reminded, 'version'>>('POST', `/quotes/${q.id}/remind`, { body: lang ? { lang } : {}, ifMatch: q.version });
    return { ...r.body, waLink: r.body.waLink ?? null, version: r.etag ?? q.version ?? '' };
  }
  async remove(q: Quote): Promise<void> { await this.api.delete(`/quotes/${q.id}`, { ifMatch: q.version }); }
  /** POST /quotes/{id}/convert (orders.create, If-Match = the quote's version); errors: 409 Quote.AlreadyConverted, 422 Quote.NoLines / Quote.ProductMissing */
  async convert(q: Quote): Promise<Converted> {
    const r = await this.api.request<ConvertDto>('POST', `/quotes/${q.id}/convert`, { ifMatch: q.version });
    const d = r.body;
    return {
      quoteId: d.quoteId, quoteNo: d.quoteNo, orderId: d.orderId, orderNo: d.orderNo, customerId: d.customerId, customerCreated: d.customerCreated, wasExpired: !!d.wasExpired,
      quoteVersion: r.etag ?? String(d.quoteVersion),
    };
  }
  /** `GET /insights/quotes/win-loss` (quotes.view): the quotes created from `from` to `to` (default: the last six months), by reason, source and month */
  async winLoss(range?: { from?: string; to?: string }): Promise<WinLoss> {
    return winLossFromDto(await this.api.get<WinLossDto>('/insights/quotes/win-loss', { from: range?.from || undefined, to: range?.to || undefined }));
  }

  /** anonymous: 201 -> the priced quote, 204 (honeypot) -> null. Errors surface as ApiError (422 Quote.*, 429, 400 per field) */
  async createPublic(q: NewQuoteInput, accessoryIds?: (lineIndex: number) => string[]): Promise<Quote | null> {
    const r = await this.api.request<PublicQuoteDto | null>('POST', '/public/quotes', { body: publicQuoteBody(q, accessoryIds) });
    return r.status === 201 && r.body ? quoteFromPublicDto(r.body, q) : null;
  }
}
