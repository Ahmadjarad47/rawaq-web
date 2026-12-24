import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { I18n } from '../../core/i18n/i18n.service';
import { ApiError } from './api-client';
import { PublicReviewApi, ReviewsApi } from './reviews.api';
import { RV_ERR_MESSAGES, isReviewConflict, reviewErrorText } from './reviews.errors';
import { nextRequest } from './testing';

const review = (over: object = {}) => ({
  id: 'r1', orderId: 'o1', orderNo: 'ORD-2026-00042', customerId: 'c1', customerName: 'منى الحربي', teamId: 't1', teamName: 'فريق 1', status: 'submitted', installedOn: '2026-12-10', requestedAt: '2026-12-11T08:00:00Z',
  requestCount: 1, expiresOn: '2027-02-09', rating: 4, comment: 'ممتاز', displayName: 'منى', consentPublish: true, city: 'حولي', family: 'pvc', submittedAt: '2026-12-11T09:00:00Z',
  moderatedAt: null, moderationNote: null, noPhone: false, publicUrl: 'https://riwaqku.com/review/abc', version: 5, ...over,
});

describe('ReviewsApi', () => {
  let ctrl: HttpTestingController;
  let api: ReviewsApi;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    ctrl = TestBed.inject(HttpTestingController);
    api = TestBed.inject(ReviewsApi);
  });

  it('lists the reviews with the filters and the server page', async () => {
    const p = api.list({ status: 'submitted', rating: 2, teamId: 'tm', from: '2026-12-01', to: '2026-12-31', q: ' منى ' }, 2, 500);
    const req = await nextRequest(ctrl, (r) => r.url.endsWith('/reviews'));
    expect(req.request.params.get('status')).toBe('submitted');
    expect(req.request.params.get('rating')).toBe('2');
    expect(req.request.params.get('teamId')).toBe('tm');
    expect(req.request.params.get('q')).toBe('منى');
    expect(req.request.params.get('page')).toBe('2');
    expect(req.request.params.get('pageSize')).toBe('200');
    req.flush({ items: [], page: 2, pageSize: 200, total: 0 });
    expect(await p).toEqual({ items: [], total: 0 });
  });

  it('leaves the status out for all and finds the review of an order by its number', async () => {
    const p = api.ofOrder('o1', 'ORD-2026-00042');
    const req = await nextRequest(ctrl, (r) => r.url.endsWith('/reviews'));
    expect(req.request.params.has('status')).toBe(false);
    expect(req.request.params.get('q')).toBe('ORD-2026-00042');
    req.flush({ items: [{ id: 'r9', orderId: 'other' }, { id: 'r1', orderId: 'o1' }], page: 1, pageSize: 20, total: 2 });
    expect((await p)?.id).toBe('r1');
  });

  it('reads a review with its ETag as the version and moderates it with If-Match', async () => {
    const read = api.review('r1');
    (await nextRequest(ctrl, (r) => r.method === 'GET' && r.url.endsWith('/reviews/r1'))).flush(review(), { headers: { ETag: '"5"' } });
    const r = await read;
    expect(r.version).toBe('5');

    const done = api.moderate(r, 'approve', ' نشر ');
    const post = await nextRequest(ctrl, (q) => q.method === 'POST' && q.url.endsWith('/reviews/r1/moderation'));
    expect(post.request.headers.get('If-Match')).toBe('"5"');
    expect(post.request.body).toEqual({ action: 'approve', note: 'نشر' });
    post.flush(review({ status: 'approved', version: 6 }), { headers: { ETag: '"6"' } });
    expect((await done).version).toBe('6');
  });

  it('fills the summary defaults and sends a manual request for an order', async () => {
    const s = api.summary('2026-12-01', '2026-12-31');
    const sum = await nextRequest(ctrl, (r) => r.url.endsWith('/reviews/summary'));
    expect(sum.request.params.get('from')).toBe('2026-12-01');
    sum.flush({ count: 3, average: 4, distribution: [0, 0, 1, 1, 1], responseRate: 0.75, byTeam: [{ teamId: 't1', name: 'فريق 1', count: 3, average: 4 }] });
    expect((await s).byTeam.length).toBe(1);

    const q = api.requestForOrder('o1');
    const post = await nextRequest(ctrl, (r) => r.method === 'POST' && r.url.endsWith('/orders/o1/review-request'));
    post.flush({ reviewId: 'r1', status: 'requested', requestCount: 1, publicUrl: 'https://riwaqku.com/review/abc' });
    expect((await q).requestCount).toBe(1);
  });

  it('turns the error codes into Arabic texts and tells a conflict from a failure', () => {
    const i18n = TestBed.inject(I18n);
    i18n.add(RV_ERR_MESSAGES);
    const e = (status: number, code: string) => new ApiError(status, code, '', '');
    expect(reviewErrorText(e(409, 'Review.NoConsent'), i18n)).toBe('لا يمكن نشر تقييم لم يوافق صاحبه على نشره');
    expect(reviewErrorText(e(409, 'Review.TooManyRequests'), i18n)).toContain('3');
    expect(reviewErrorText(e(412, 'Concurrency.Stale'), i18n)).toContain('تم تعديل');
    expect(isReviewConflict(e(409, 'x'))).toBe(true);
    expect(isReviewConflict(e(400, 'x'))).toBe(false);
  });
});

describe('PublicReviewApi', () => {
  let ctrl: HttpTestingController;
  let api: PublicReviewApi;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    ctrl = TestBed.inject(HttpTestingController);
    api = TestBed.inject(PublicReviewApi);
  });

  it('reads the page by its token and posts the review with the empty bot trap, trimming the text', async () => {
    const read = api.review('a'.repeat(32));
    (await nextRequest(ctrl, (r) => r.method === 'GET' && r.url.endsWith('/public/reviews/' + 'a'.repeat(32)))).flush({ state: 'open', doorCount: 2 });
    expect((await read).state).toBe('open');

    const send = api.submit('abc', { rating: 2, comment: '  بطيء  ', displayName: ' ', consentPublish: false });
    const req = await nextRequest(ctrl, (r) => r.method === 'POST' && r.url.endsWith('/public/reviews/abc'));
    expect(req.request.body).toEqual({ rating: 2, comment: 'بطيء', displayName: null, consentPublish: false, website: '' });
    req.flush({ googleReviewUrl: 'https://g.page/r/x' });
    expect(await send).toEqual({ googleReviewUrl: 'https://g.page/r/x' });
    ctrl.verify();
  });

  it('a submit that answers a null link (no link in the settings) gives null, and the list asks for the limit and the minimum stars', async () => {
    const send = api.submit('abc', { rating: 5, comment: '', displayName: 'ليلى', consentPublish: true });
    (await nextRequest(ctrl, (r) => r.method === 'POST')).flush({ googleReviewUrl: null });
    expect((await send).googleReviewUrl).toBeNull();

    const list = api.testimonials(3, 4);
    const req = await nextRequest(ctrl, (r) => r.method === 'GET' && r.url.endsWith('/public/reviews'));
    expect(req.request.params.get('limit')).toBe('3');
    expect(req.request.params.get('minRating')).toBe('4');
    req.flush([{ displayName: 'ليلى', rating: 5, comment: null, city: null, family: null, submittedOn: '2026-12-11' }]);
    expect((await list).length).toBe(1);
  });
});
