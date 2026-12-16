import { Injectable, inject } from '@angular/core';
import {
  EMPTY_REVIEW_SUMMARY, PublicReview, Review, ReviewAction, ReviewRequestResult, ReviewRow, ReviewStatus, ReviewSubmission, ReviewSubmitResult, ReviewSummary, SITE_LIMIT_DEFAULT, Testimonial,
} from '../../domain/reviews/reviews';
import { Paged } from '../server-pager';
import { ApiClient } from './api-client';
import { PagedList } from './http-repository';
import { botTrap } from './bot-trap';

/** the filters of `GET /reviews`: the status, the stars, the installing team, the day of the submission (`from`, `to`) and a free text */
export interface ReviewQuery { status?: ReviewStatus | 'all'; rating?: number | null; teamId?: string; from?: string; to?: string; q?: string }

type WithVersion<T> = Omit<T, 'version'> & { version: number | string };
const withVersion = <T extends { version: string }>(body: WithVersion<T>, etag: string | null): T => ({ ...body, version: etag ?? String(body.version) }) as unknown as T;

/**
 * Review endpoints for the office (docs/modules/25-reviews.md): `aftersales.view` reads the list, the detail and the summary, `aftersales.edit` publishes or hides (with `If-Match`),
 * `aftersales.create` sends (or sends again) the request of an order. The text and stars of the customer are never edited.
 */
@Injectable({ providedIn: 'root' })
export class ReviewsApi {
  private readonly api = inject(ApiClient);

  async list(f: ReviewQuery, page: number, pageSize: number): Promise<Paged<ReviewRow>> {
    const r = await this.api.get<PagedList<ReviewRow>>('/reviews', {
      status: f.status && f.status !== 'all' ? f.status : undefined, rating: f.rating || undefined, teamId: f.teamId || undefined, from: f.from || undefined, to: f.to || undefined,
      q: f.q?.trim() || undefined, page, pageSize: Math.min(pageSize, 200),
    });
    return { items: r.items, total: r.total };
  }
  async review(id: string): Promise<Review> {
    const r = await this.api.request<WithVersion<Review>>('GET', `/reviews/${encodeURIComponent(id)}`);
    return withVersion<Review>(r.body, r.etag);
  }
  /** R10: approve (needs the customer's consent) or hide, with an internal note */
  async moderate(r: Pick<Review, 'id' | 'version'>, action: ReviewAction, note?: string): Promise<Review> {
    const res = await this.api.request<WithVersion<Review>>('POST', `/reviews/${r.id}/moderation`, { body: { action, note: note?.trim() || null }, ifMatch: r.version });
    return withVersion<Review>(res.body, res.etag);
  }
  async summary(from?: string, to?: string): Promise<ReviewSummary> {
    const s = await this.api.get<Partial<ReviewSummary>>('/reviews/summary', { from: from || undefined, to: to || undefined });
    return { ...EMPTY_REVIEW_SUMMARY, ...s, distribution: s.distribution ?? EMPTY_REVIEW_SUMMARY.distribution, byTeam: s.byTeam ?? [] };
  }
  /** R12: sends the request (or sends it again); an old installed order gets its review row */
  requestForOrder(orderId: string): Promise<ReviewRequestResult> { return this.api.post<ReviewRequestResult>(`/orders/${orderId}/review-request`); }
  /** the review of one order (the order page): the list finds it by the order number */
  async ofOrder(orderId: string, orderNo: string): Promise<ReviewRow | null> {
    return (await this.list({ q: orderNo }, 1, 20)).items.find((r) => r.orderId === orderId) ?? null;
  }
}

/** the anonymous review page and the testimonials of the site (`/public/reviews`): nothing private comes back, the submit is rate limited (429) */
@Injectable({ providedIn: 'root' })
export class PublicReviewApi {
  private readonly api = inject(ApiClient);

  /** 404 for an unknown link or one that was not sent yet */
  review(token: string): Promise<PublicReview> { return this.api.get<PublicReview>(`/public/reviews/${encodeURIComponent(token)}`); }
  /** 200 `{ googleReviewUrl }` for every rating; 409 already submitted, 410 expired; `website` is the bot trap (botTrap(): empty unless a bot filled the hidden field) */
  async submit(token: string, s: ReviewSubmission): Promise<ReviewSubmitResult> {
    const res = await this.api.request<ReviewSubmitResult>('POST', `/public/reviews/${encodeURIComponent(token)}`, {
      body: { rating: s.rating, comment: s.comment.trim() || null, displayName: s.displayName.trim() || null, consentPublish: s.consentPublish, website: botTrap() },
    });
    return { googleReviewUrl: res.body?.googleReviewUrl ?? null };
  }
  /** the approved reviews for the site, newest first (R13) */
  testimonials(limit: number = SITE_LIMIT_DEFAULT, minRating?: number): Promise<Testimonial[]> {
    return this.api.get<Testimonial[]>('/public/reviews', { limit, minRating: minRating || undefined });
  }
}
