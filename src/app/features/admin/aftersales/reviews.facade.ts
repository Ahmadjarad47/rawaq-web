import { Injectable, inject, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { DATA_MODE } from '../../../data/data.config';
import { CRM_ERR_MESSAGES } from '../../../data/http/crm.errors';
import { OperationsApi } from '../../../data/http/operations.api';
import { ReviewsApi } from '../../../data/http/reviews.api';
import { RV_ERR_MESSAGES, isReviewConflict, reviewErrorText } from '../../../data/http/reviews.errors';
import { ServerPager } from '../../../data/server-pager';
import { Team } from '../../../domain/delivery/delivery';
import { EMPTY_REVIEW_SUMMARY, Review, ReviewAction, ReviewRequestResult, ReviewRow, ReviewStatus, ReviewSummary } from '../../../domain/reviews/reviews';

const HTTP = DATA_MODE === 'http';

/** what the review list sends: the status button, the stars, the team and the search text */
export interface ReviewPageQuery { status: ReviewStatus | 'all'; rating: number; teamId: string; q: string }

/**
 * Reviews (spec 25). The demo builds have no backend (`available` false). http: the list is SERVER paged (`GET /reviews`), the summary cards are `GET /reviews/summary`, one review is read with its ETag before
 * it is moderated and every moderation carries `If-Match`. A 412/409/404 re-reads the record and the list. The topic `reviews` of the live stream calls `refresh()`.
 */
@Injectable({ providedIn: 'root' })
export class ReviewsFacade {
  private readonly api = HTTP ? inject(ReviewsApi) : null;
  private readonly ops = HTTP ? inject(OperationsApi) : null;
  private readonly i18n = inject(I18n);
  readonly available = HTTP;
  readonly summary = signal<ReviewSummary>(EMPTY_REVIEW_SUMMARY);
  readonly teams = signal<Team[]>([]);

  readonly reviews = new ServerPager<ReviewRow, ReviewPageQuery>(
    async (q, page, size) => this.api
      ? this.api.list({ status: q.status, rating: q.rating || null, teamId: q.teamId || undefined, q: q.q }, page, size)
      : { items: [], total: 0 },
    { status: 'all', rating: 0, teamId: '', q: '' },
    { pageSize: 10 },
  );

  constructor() { this.i18n.add(CRM_ERR_MESSAGES); this.i18n.add(RV_ERR_MESSAGES); }

  /** the live stream only re-reads what the screen already loaded */
  loaded(): boolean { return this.reviews.loadedOnce(); }
  /** the reviews tab opens (first time): the first page, the summary and the teams of the filter */
  async open(): Promise<void> {
    if (!this.api || this.reviews.loadedOnce()) return;
    await Promise.all([this.reviews.reload(), this.refreshSummary().catch(() => undefined), this.loadTeams()]);
  }
  /** live event / after a write */
  async refresh(): Promise<void> { await Promise.all([this.reviews.reload(), this.refreshSummary().catch(() => undefined)]); }
  async refreshSummary(): Promise<void> { if (this.api) this.summary.set(await this.api.summary()); }
  async loadTeams(): Promise<void> {
    if (!this.ops || this.teams().length) return;
    try { this.teams.set((await this.ops.listTeams()).filter((t) => t.kind === 'installation' && t.active !== false)); } catch { /* the filter is optional: the list still works without it */ }
  }

  review(id: string): Promise<Review> { return this.need().review(id); }
  /** the review of an order (the order page), or null when the order has none */
  ofOrder(orderId: string, orderNo: string): Promise<ReviewRow | null> { return this.need().ofOrder(orderId, orderNo); }
  async moderate(r: Review, action: ReviewAction, note?: string): Promise<Review> { const x = await this.need().moderate(r, action, note); void this.refresh(); return x; }
  async requestForOrder(orderId: string): Promise<ReviewRequestResult> { const x = await this.need().requestForOrder(orderId); void this.refresh(); return x; }

  errorText(e: unknown): string { return reviewErrorText(e, this.i18n); }
  /** after a conflict the record and the list are stale */
  isConflict = isReviewConflict;

  private need(): ReviewsApi { if (!this.api) throw new Error('Reviews need the server'); return this.api; }
}
