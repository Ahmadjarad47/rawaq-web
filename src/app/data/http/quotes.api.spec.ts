import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { I18n } from '../../core/i18n/i18n.service';
import { QuotesFacade, NewQuote } from '../../features/site/quotes.facade';
import { Quote } from '../../domain/quotes/quote';
import { ApiError } from './api-client';
import { CRM_ERR_MESSAGES, crmErrorText } from './crm.errors';
import { MasterDataApi } from './masterdata.api';
import { provideMasterDataHttp } from './masterdata.providers';
import { QuotesApi } from './quotes.api';
import { provideQuotesHttp } from './quotes.providers';
import { BundleDto } from './masterdata.mapper';
import { nextRequest } from './testing';

/** the public bundle after the admin removed `glass` from the allowed accessories: only the handle is left, `modern` is a plain (non-glass) family */
const masterDataBundle = (): BundleDto => ({
  lookups: {
    'door-family': [{ code: 'modern', ar: 'مودرن', en: 'Modern', active: true, order: 1, shape: 'plain' }],
    accessory: [
      { code: 'handle', ar: 'مقبض', en: 'Handle', active: true, order: 1, price: 6, accKind: 'handle', glassOnly: false, defaultOn: true },
      { code: 'glass', ar: 'زجاج', en: 'Glass', active: true, order: 2, price: 9, accKind: 'glass', glassOnly: true, defaultOn: false },
    ],
  },
  settings: { sizes: { minW: 60, maxW: 120, minH: 180, maxH: 260 }, presets: [], contact: { phone: '1', whatsapp: '2', email: 'a@b.co' }, production: { workingDays: [0], hoursPerDay: 8 } },
  projects: [],
});
const pubLine = { productId: 'p1', productName: 'باب', productNameEn: 'Door', type: 'WPVC', family: 'modern', color: 'oak', width: 100, height: 230, qty: 2, unitPrice: 75, accessories: [{ id: 'handle', price: 6 }], lineTotal: 162 };
const draft = (over: Partial<NewQuote> = {}): NewQuote => ({
  customerName: 'منى', phone: '+965 9977 1020', source: 'configurator', eta: '2026-12-20', total: 5,
  lines: [{ productId: 'p1', productName: 'x', productNameEn: 'x', type: 'WPVC', family: 'modern', color: 'oak', width: 100, height: 230, qty: 2, unitPrice: 1, accessories: [{ id: 'handle', price: 0 }, { id: 'glass', price: 0 }], lineTotal: 5 }],
  ...over,
});
const created = { id: 'q9', no: 'Q-0003', status: 'new', source: 'configurator', total: 162, eta: '2026-12-20', createdAt: '2026-12-07T10:00:00Z', lines: [pubLine] };
const listRow = (over: object = {}) => ({ id: 'q1', no: 'Q-0001', customerName: 'م', phone: '1', source: 'contact', doorCount: 0, total: 0, status: 'new', createdAt: '2026-12-01T00:00:00Z', version: 3, ...over });

describe('QuotesApi + public quote flow', () => {
  let ctrl: HttpTestingController;
  let facade: QuotesFacade;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideQuotesHttp(), provideMasterDataHttp()] });
    ctrl = TestBed.inject(HttpTestingController);
    facade = TestBed.inject(QuotesFacade);
  });

  it('create posts ids/sizes to /public/quotes and returns the server number + total WITHOUT loading the quotes list', async () => {
    const p = facade.create(draft());
    const req = await nextRequest(ctrl, (r) => r.method === 'POST' && r.urlWithParams === '/api/v1/public/quotes');
    const body = req.request.body as { lines: Record<string, unknown>[]; website: string; clientTotal: number; source: string };
    expect(body.lines[0]).toEqual({ productId: 'p1', color: 'oak', width: 100, height: 230, qty: 2, accessoryIds: ['handle', 'glass'] });
    expect(body.website).toBe('');
    expect(body.clientTotal).toBe(5);
    req.flush(created, { status: 201, statusText: 'Created' });
    const q = await p;
    expect(q).toMatchObject({ no: 'Q-0003', total: 162, id: 'q9' });
    expect(q.lines[0].unitPrice).toBe(75);
    ctrl.expectNone((r) => r.url.endsWith('/quotes') && r.method === 'GET');
    ctrl.verify();
    expect(facade.loaded()).toBe(false);
  });

  it('contact messages go through the same endpoint with no lines', async () => {
    const p = facade.create(draft({ source: 'contact', lines: [], total: 0, notes: 'رسالة' }));
    const req = await nextRequest(ctrl, (r) => r.urlWithParams === '/api/v1/public/quotes');
    expect(req.request.body).toMatchObject({ source: 'contact', lines: [], notes: 'رسالة' });
    req.flush({ ...created, source: 'contact', total: 0, lines: [] }, { status: 201, statusText: 'Created' });
    expect((await p).no).toBe('Q-0003');
  });

  it('Quote.AccessoryNotAllowed: reloads the master data once, then retries with only the still-allowed accessories', async () => {
    const p = facade.create(draft());
    const first = await nextRequest(ctrl, (r) => r.method === 'POST' && r.urlWithParams === '/api/v1/public/quotes');
    first.flush({ type: 'x', title: 'غير مسموح', status: 422, code: 'Quote.AccessoryNotAllowed' }, { status: 422, statusText: 'Unprocessable' });
    (await nextRequest(ctrl, (r) => r.method === 'GET' && r.urlWithParams === '/api/v1/public/master-data')).flush(masterDataBundle());
    const second = await nextRequest(ctrl, (r) => r.method === 'POST' && r.urlWithParams === '/api/v1/public/quotes');
    // `glass` is a glass-only accessory and the model is not a glass family: it is dropped, `handle` stays
    expect((second.request.body as { lines: { accessoryIds: string[] }[] }).lines[0].accessoryIds).toEqual(['handle']);
    second.flush(created, { status: 201, statusText: 'Created' });
    expect((await p).no).toBe('Q-0003');
    ctrl.verify();
  });

  it('a second AccessoryNotAllowed is not retried again: the error reaches the caller', async () => {
    const p = facade.create(draft());
    (await nextRequest(ctrl, (r) => r.method === 'POST')).flush({ code: 'Quote.AccessoryNotAllowed', status: 422 }, { status: 422, statusText: 'x' });
    (await nextRequest(ctrl, (r) => r.method === 'GET')).flush(masterDataBundle());
    (await nextRequest(ctrl, (r) => r.method === 'POST')).flush({ code: 'Quote.AccessoryNotAllowed', status: 422 }, { status: 422, statusText: 'x' });
    await expect(p).rejects.toMatchObject({ code: 'Quote.AccessoryNotAllowed' });
  });

  it('other rejections (429 rate limit, 422 product unavailable, 400 field) are not retried and surface as ApiError', async () => {
    const p = facade.create(draft());
    (await nextRequest(ctrl, (r) => r.method === 'POST')).flush({ code: 'RateLimit.Exceeded', status: 429 }, { status: 429, statusText: 'Too Many' });
    const e = (await p.catch((x) => x)) as ApiError;
    expect(e).toBeInstanceOf(ApiError);
    expect(e.status).toBe(429);
    ctrl.expectNone(() => true);
  });

  it('a 204 (honeypot swallowed it) is not shown as a success', async () => {
    const p = facade.create(draft());
    (await nextRequest(ctrl, (r) => r.method === 'POST')).flush(null, { status: 204, statusText: 'No Content' });
    await expect(p).rejects.toBeInstanceOf(ApiError);
  });

  describe('admin', () => {
    it('the list is ONE server page (status/q/sort/page/pageSize as query params, never every page) and /quotes/counts drives the KPIs', async () => {
      const p = facade.openList();
      const list = await nextRequest(ctrl, (r) => r.url === '/api/v1/quotes');
      expect(list.request.params.get('status')).toBe('all');
      expect(list.request.params.get('sort')).toBe('newest');
      expect(list.request.params.get('page')).toBe('1');
      expect(list.request.params.get('pageSize')).toBe('10');
      list.flush({ items: [listRow(), listRow({ id: 'q2', no: 'Q-0002', status: 'contacted', total: 856, doorCount: 8 })], page: 1, pageSize: 10, total: 60000 });
      (await nextRequest(ctrl, (r) => r.url === '/api/v1/quotes/counts')).flush({ all: 60000, new: 1, contacted: 1, converted: 0, lost: 0, openValue: 856 });
      await p;
      expect(facade.items().map((q) => q.no)).toEqual(['Q-0001', 'Q-0002']);
      expect(facade.pager.total()).toBe(60000);
      expect(facade.summary()).toEqual({ all: 60000, new: 1, contacted: 1, converted: 0, lost: 0, openValue: 856, followUpDue: 0, expiring: 0, expired: 0 });
      await new Promise((r) => setTimeout(r));
      ctrl.verify();
    });

    it('tab / search / sort / page changes refetch one page with the matching query params (search resets to page 1)', async () => {
      const p = facade.openList();
      (await nextRequest(ctrl, (r) => r.url === '/api/v1/quotes')).flush({ items: [listRow()], page: 1, pageSize: 10, total: 80 });
      (await nextRequest(ctrl, (r) => r.url === '/api/v1/quotes/counts')).flush({ all: 80, new: 0, contacted: 0, converted: 0, lost: 0, openValue: 0 });
      await p;
      const pg = facade.pager.setPage(4, 10);
      const r1 = await nextRequest(ctrl, (r) => r.url === '/api/v1/quotes');
      expect(r1.request.params.get('page')).toBe('5');
      r1.flush({ items: [listRow()], page: 5, pageSize: 10, total: 80 });
      await pg;
      const q = facade.pager.setQuery({ status: 'contacted', q: ' 9977 ', sort: 'total' });
      const r2 = await nextRequest(ctrl, (r) => r.url === '/api/v1/quotes');
      expect(r2.request.params.get('page')).toBe('1');
      expect(r2.request.params.get('status')).toBe('contacted');
      expect(r2.request.params.get('q')).toBe('9977');
      expect(r2.request.params.get('sort')).toBe('total');
      r2.flush({ items: [], page: 1, pageSize: 10, total: 0 });
      await q;
      expect(facade.pager.total()).toBe(0);
      ctrl.verify();
    });

    it('a live refresh re-reads the CURRENT page and the counts, not the whole list', async () => {
      const p = facade.openList();
      (await nextRequest(ctrl, (r) => r.url === '/api/v1/quotes')).flush({ items: [listRow()], page: 1, pageSize: 10, total: 80 });
      (await nextRequest(ctrl, (r) => r.url === '/api/v1/quotes/counts')).flush({ all: 80, new: 0, contacted: 0, converted: 0, lost: 0, openValue: 0 });
      await p;
      const pg = facade.pager.setPage(1, 10);
      (await nextRequest(ctrl, (r) => r.url === '/api/v1/quotes')).flush({ items: [listRow()], page: 2, pageSize: 10, total: 80 });
      await pg;
      const rf = facade.load();
      const again = await nextRequest(ctrl, (r) => r.url === '/api/v1/quotes');
      expect(again.request.params.get('page')).toBe('2');
      again.flush({ items: [listRow()], page: 2, pageSize: 10, total: 81 });
      (await nextRequest(ctrl, (r) => r.url === '/api/v1/quotes/counts')).flush({ all: 81, new: 0, contacted: 0, converted: 0, lost: 0, openValue: 0 });
      await rf;
      expect(facade.pager.total()).toBe(81);
      await new Promise((r) => setTimeout(r));
      ctrl.verify();
    });

    it('setStatus PATCHes with If-Match = the quote version, stores the server detail and refreshes the counts', async () => {
      facade.setLocal([{ ...(listRow() as unknown as Quote), version: '3', lines: [], createdAt: '2026-12-01', status: 'new' }]);
      const p = facade.setStatus('q1', 'contacted');
      const req = await nextRequest(ctrl, (r) => r.method === 'PATCH' && r.urlWithParams === '/api/v1/quotes/q1/status');
      expect(req.request.headers.get('If-Match')).toBe('"3"');
      expect(req.request.body).toEqual({ status: 'contacted' });
      req.flush({ ...listRow({ status: 'contacted', version: 4 }), lines: [pubLine], email: null }, { headers: { ETag: '"4"' } });
      (await nextRequest(ctrl, (r) => r.url === '/api/v1/quotes/counts')).flush({ all: 1, new: 0, contacted: 1, converted: 0, lost: 0, openValue: 0 });
      await p;
      expect(facade.byId('q1')).toMatchObject({ status: 'contacted', version: '4' });
      expect(facade.byId('q1')?.lines.length).toBe(1);
    });

    it('a 409 invalid transition reloads the rows and rethrows for the page to explain', async () => {
      facade.setLocal([{ ...(listRow() as unknown as Quote), version: '3', lines: [], createdAt: '2026-12-01', status: 'new' }]);
      const op = facade.openList();
      (await nextRequest(ctrl, (r) => r.url === '/api/v1/quotes')).flush({ items: [listRow()], page: 1, pageSize: 10, total: 1 });
      (await nextRequest(ctrl, (r) => r.url === '/api/v1/quotes/counts')).flush({ all: 1, new: 1, contacted: 0, converted: 0, lost: 0, openValue: 0 });
      await op;
      const p = facade.setStatus('q1', 'contacted').catch((e) => e);
      (await nextRequest(ctrl, (r) => r.method === 'PATCH')).flush({ code: 'Quote.InvalidTransition', status: 409, title: 'x' }, { status: 409, statusText: 'Conflict' });
      (await nextRequest(ctrl, (r) => r.url === '/api/v1/quotes')).flush({ items: [listRow({ status: 'lost' })], page: 1, pageSize: 200, total: 1 });
      (await nextRequest(ctrl, (r) => r.url === '/api/v1/quotes/counts')).flush({ all: 1, new: 0, contacted: 0, converted: 0, lost: 1, openValue: 0 });
      const e = (await p) as ApiError;
      expect(e.code).toBe('Quote.InvalidTransition');
      expect(facade.byId('q1')?.status).toBe('lost');
    });

    it('delete sends If-Match and drops the row', async () => {
      facade.setLocal([{ ...(listRow() as unknown as Quote), version: '3', lines: [], createdAt: '2026-12-01', status: 'new' }]);
      const p = facade.remove('q1');
      const req = await nextRequest(ctrl, (r) => r.method === 'DELETE' && r.urlWithParams === '/api/v1/quotes/q1');
      expect(req.request.headers.get('If-Match')).toBe('"3"');
      req.flush(null, { status: 204, statusText: 'No Content' });
      (await nextRequest(ctrl, (r) => r.url === '/api/v1/quotes/counts')).flush({ all: 0, new: 0, contacted: 0, converted: 0, lost: 0, openValue: 0 });
      await p;
      expect(facade.items()).toEqual([]);
    });

    it('convert POSTs with If-Match, returns the created order and re-reads the quote (now converted)', async () => {
      facade.setLocal([{ ...(listRow({ source: 'configurator' }) as unknown as Quote), version: '3', lines: [], createdAt: '2026-12-01', status: 'contacted' }]);
      const p = facade.convert('q1');
      const req = await nextRequest(ctrl, (r) => r.method === 'POST' && r.urlWithParams === '/api/v1/quotes/q1/convert');
      expect(req.request.headers.get('If-Match')).toBe('"3"');
      req.flush({ quoteId: 'q1', quoteNo: 'Q-0001', orderId: 'o1', orderNo: 'ORD-2026-00029', customerId: 'c1', customerCreated: true, quoteVersion: 4 }, { headers: { ETag: '"4"' } });
      (await nextRequest(ctrl, (r) => r.method === 'GET' && r.urlWithParams === '/api/v1/quotes/q1')).flush({ ...listRow({ status: 'converted', orderId: 'o1', version: 4 }), order: { id: 'o1', no: 'ORD-2026-00029' }, lines: [pubLine] });
      (await nextRequest(ctrl, (r) => r.url === '/api/v1/quotes/counts')).flush({ all: 1, new: 0, contacted: 0, converted: 1, lost: 0, openValue: 0 });
      const r = await p;
      expect(r).toEqual({ quoteId: 'q1', quoteNo: 'Q-0001', orderId: 'o1', orderNo: 'ORD-2026-00029', customerId: 'c1', customerCreated: true, wasExpired: false, quoteVersion: '4' });
      expect(facade.byId('q1')).toMatchObject({ status: 'converted', orderNo: 'ORD-2026-00029' });
    });

    it('convert without an ETag falls back to the body quoteVersion', async () => {
      const api = TestBed.inject(QuotesApi);
      const p = api.convert({ ...(listRow() as unknown as Quote), version: '3', lines: [], createdAt: '2026-12-01', status: 'contacted' });
      (await nextRequest(ctrl, (r) => r.method === 'POST' && r.url.endsWith('/convert'))).flush({ quoteId: 'q1', quoteNo: 'Q-0001', orderId: 'o1', orderNo: 'ORD-2026-00029', customerId: 'c1', customerCreated: false, quoteVersion: 7 });
      expect(await p).toMatchObject({ customerCreated: false, quoteVersion: '7' });
    });

    it('convert of an already converted quote rejects with the 409 code and reloads the list', async () => {
      facade.setLocal([{ ...(listRow() as unknown as Quote), version: '3', lines: [], createdAt: '2026-12-01', status: 'contacted' }]);
      const p = facade.convert('q1').catch((e) => e);
      (await nextRequest(ctrl, (r) => r.method === 'POST' && r.url.endsWith('/convert'))).flush({ code: 'Quote.AlreadyConverted', title: 't', detail: 'd' }, { status: 409, statusText: 'Conflict' });
      // a 409 means our rows are stale: the counters (and the page on screen, when the list screen is open) are re-read before the rejection reaches the caller
      (await nextRequest(ctrl, (r) => r.url === '/api/v1/quotes/counts')).flush({ all: 0, new: 0, contacted: 0, converted: 0, lost: 0, openValue: 0 });
      const e = (await p) as ApiError;
      expect(e.status).toBe(409);
      expect(e.code).toBe('Quote.AlreadyConverted');
      expect(crmErrorText(e, (() => { const i = TestBed.inject(I18n); i.add(CRM_ERR_MESSAGES); i.lang.set('en'); return i; })())).toContain('already converted');
    });
  });

  it('QuotesApi.detail takes the version from the ETag', async () => {
    const api = TestBed.inject(QuotesApi);
    const p = api.detail('q1');
    (await nextRequest(ctrl, (r) => r.urlWithParams === '/api/v1/quotes/q1')).flush({ ...listRow({ version: 9 }), lines: [] }, { headers: { ETag: '"10"' } });
    expect((await p).version).toBe('10');
  });
});

describe('crmErrorText', () => {
  const i18n = (): I18n => { TestBed.configureTestingModule({}); const i = TestBed.inject(I18n); i.add(CRM_ERR_MESSAGES); i.lang.set('en'); return i; };
  const err = (status: number, code: string, body: object = {}) => new ApiError(status, code, 't', 'تفصيل', { code, ...body });
  it('maps known codes, shows the order count of Customer.InUse and the per-field 400 messages', () => {
    const t = i18n();
    expect(crmErrorText(err(409, 'Customer.InUse', { usage: [{ source: 'orders', n: 3 }] }), t)).toContain('3 orders');
    expect(crmErrorText(err(422, 'Customer.TypeInactive'), t)).toBe(t.t('crm.err.typeInactive'));
    expect(crmErrorText(err(412, 'Concurrency.Stale'), t)).toBe(t.t('crm.err.stale'));
    expect(crmErrorText(err(429, 'RateLimit.Exceeded'), t)).toBe(t.t('crm.err.rate'));
    expect(crmErrorText(err(400, 'Validation', { errors: { 'lines[0].width': ['العرض بين 60 و120 سم'], phone: ['الهاتف قصير'] } }), t)).toBe('العرض بين 60 و120 سم · الهاتف قصير');
    expect(crmErrorText(err(500, 'Boom'), t)).toBe('تفصيل');
    expect(crmErrorText(err(0, 'Network.Unreachable'), t)).toBe(t.t('crm.err.network'));
  });
});

describe('quote follow-up (part 22)', () => {
  let ctrl: HttpTestingController;
  let facade: QuotesFacade;
  let api: QuotesApi;
  const open = (over: object = {}) => ({
    ...listRow({ version: 3, validUntil: '2026-12-20', followUpAt: '2026-12-12', lastContactAt: null, expired: false, lostReason: null, remindersSent: 0, ...over }), lines: [], email: null, lostNote: null, messages: [],
  });
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideQuotesHttp(), provideMasterDataHttp()] });
    ctrl = TestBed.inject(HttpTestingController);
    facade = TestBed.inject(QuotesFacade);
    api = TestBed.inject(QuotesApi);
    facade.setLocal([{ ...(listRow() as unknown as Quote), version: '3', lines: [], createdAt: '2026-12-01', status: 'new' }]);
  });
  const counts = async (body: object = {}) => (await nextRequest(ctrl, (r) => r.url === '/api/v1/quotes/counts')).flush({ all: 1, new: 1, contacted: 0, converted: 0, lost: 0, openValue: 0, ...body });

  it('the list sends the follow-up filter and the counters come back with the follow-up numbers (a server without them reads as 0)', async () => {
    const p = api.list({ status: 'all', followUp: 'due' }, 1, 10);
    const r = await nextRequest(ctrl, (x) => x.url === '/api/v1/quotes');
    expect(r.request.params.get('followUp')).toBe('due');
    r.flush({ items: [open()], page: 1, pageSize: 10, total: 1 });
    expect((await p).items[0]).toMatchObject({ validUntil: '2026-12-20', followUpAt: '2026-12-12', expired: false, remindersSent: 0 });
    const none = api.list({ status: 'all' }, 1, 10);
    const r2 = await nextRequest(ctrl, (x) => x.url === '/api/v1/quotes');
    expect(r2.request.params.has('followUp')).toBe(false);
    r2.flush({ items: [], page: 1, pageSize: 10, total: 0 });
    await none;
    const c = api.counts();
    (await nextRequest(ctrl, (x) => x.url === '/api/v1/quotes/counts')).flush({ all: 11, new: 6, contacted: 0, converted: 1, lost: 4, openValue: 5, followUpDue: 3, expiring: 2, expired: 1 });
    expect(await c).toMatchObject({ followUpDue: 3, expiring: 2, expired: 1 });
    const old = api.counts();
    (await nextRequest(ctrl, (x) => x.url === '/api/v1/quotes/counts')).flush({ all: 1, new: 1, contacted: 0, converted: 0, lost: 0, openValue: 0 });
    expect(await old).toMatchObject({ followUpDue: 0, expiring: 0, expired: 0 });
  });

  it('logContact POSTs the note and the next day with If-Match, keeps the lines already read and refreshes the counters', async () => {
    facade.setLocal([{ ...(listRow() as unknown as Quote), version: '3', lines: [{ productId: 'p1' } as never], createdAt: '2026-12-01', status: 'new' }]);
    const p = facade.logContact('q1', ' اتصلت ', '2026-12-15');
    const req = await nextRequest(ctrl, (r) => r.method === 'POST' && r.urlWithParams === '/api/v1/quotes/q1/contact-log');
    expect(req.request.headers.get('If-Match')).toBe('"3"');
    expect(req.request.body).toEqual({ note: 'اتصلت', nextFollowUp: '2026-12-15' });
    req.flush(open({ status: 'contacted', version: 4, lastContactAt: '2026-12-11T09:00:00Z', followUpAt: '2026-12-15' }), { headers: { ETag: '"4"' } });
    await counts({ new: 0, contacted: 1 });
    await p;
    expect(facade.byId('q1')).toMatchObject({ status: 'contacted', version: '4', followUpAt: '2026-12-15', lastContactAt: '2026-12-11T09:00:00Z' });
    expect(facade.byId('q1')?.lines.length).toBe(1);
  });

  it('an empty note and no next day go as null (the server then uses the default days)', async () => {
    const p = facade.logContact('q1', '  ', '');
    const req = await nextRequest(ctrl, (r) => r.method === 'POST');
    expect(req.request.body).toEqual({ note: null, nextFollowUp: null });
    req.flush(open({ version: 4 }), { headers: { ETag: '"4"' } });
    await counts();
    await p;
  });

  it('updateFollowUp PATCHes only the fields given; null clears the follow-up', async () => {
    const a = facade.updateFollowUp('q1', { validUntil: '2026-12-31' });
    const r1 = await nextRequest(ctrl, (r) => r.method === 'PATCH' && r.urlWithParams === '/api/v1/quotes/q1/follow-up');
    expect(r1.request.body).toEqual({ validUntil: '2026-12-31' });
    r1.flush(open({ version: 4, validUntil: '2026-12-31' }), { headers: { ETag: '"4"' } });
    await counts();
    await a;
    const b = facade.updateFollowUp('q1', { followUpAt: null });
    const r2 = await nextRequest(ctrl, (r) => r.method === 'PATCH');
    expect(r2.request.headers.get('If-Match')).toBe('"4"');
    expect(r2.request.body).toEqual({ followUpAt: null });
    r2.flush({ ...open({ version: 5, validUntil: '2026-12-31' }), followUpAt: null }, { headers: { ETag: '"5"' } });
    await counts();
    await b;
    expect(facade.byId('q1')?.followUpAt).toBeUndefined();
    expect(facade.byId('q1')?.validUntil).toBe('2026-12-31');
  });

  it('setStatus lost sends the reason and the note; reopening sends none', async () => {
    const p = facade.setStatus('q1', 'lost', { reason: 'price', note: ' غالي ' });
    const req = await nextRequest(ctrl, (r) => r.method === 'PATCH' && r.urlWithParams === '/api/v1/quotes/q1/status');
    expect(req.request.body).toEqual({ status: 'lost', lostReason: 'price', lostNote: 'غالي' });
    req.flush({ ...open({ status: 'lost', version: 4, lostReason: 'price' }), followUpAt: null, lostNote: 'غالي' }, { headers: { ETag: '"4"' } });
    await counts({ new: 0, lost: 1 });
    await p;
    expect(facade.byId('q1')).toMatchObject({ status: 'lost', lostReason: 'price', lostNote: 'غالي' });
    const re = facade.setStatus('q1', 'contacted');
    const r2 = await nextRequest(ctrl, (r) => r.method === 'PATCH');
    expect(r2.request.body).toEqual({ status: 'contacted' });
    r2.flush(open({ status: 'contacted', version: 5 }), { headers: { ETag: '"5"' } });
    await counts();
    await re;
  });

  it('a lost-reason refusal surfaces its code for the dialog', async () => {
    const p = facade.setStatus('q1', 'lost', { reason: 'ghost' }).catch((e) => e);
    (await nextRequest(ctrl, (r) => r.method === 'PATCH')).flush({ code: 'Quote.LostReasonUnknown', status: 422 }, { status: 422, statusText: 'x' });
    expect(((await p) as ApiError).code).toBe('Quote.LostReasonUnknown');
  });

  it('remind POSTs with If-Match and answers the message; the quote is re-read for its counter and its message list', async () => {
    const p = facade.remind('q1', 'en');
    const req = await nextRequest(ctrl, (r) => r.method === 'POST' && r.urlWithParams === '/api/v1/quotes/q1/remind');
    expect(req.request.headers.get('If-Match')).toBe('"3"');
    expect(req.request.body).toEqual({ lang: 'en' });
    req.flush({ messageId: 'm1', channel: 'manual', status: 'queued', waLink: 'https://wa.me/1?text=x', remindersSent: 1 }, { headers: { ETag: '"4"' } });
    const detail = await nextRequest(ctrl, (r) => r.method === 'GET' && r.urlWithParams === '/api/v1/quotes/q1');
    detail.flush({ ...open({ version: 4, remindersSent: 1 }), messages: [{ id: 'm1', status: 'queued', channel: 'manual', queuedAt: '2026-12-11T09:00:00Z', sentAt: null }] }, { headers: { ETag: '"4"' } });
    await counts();
    const r = await p;
    expect(r).toEqual({ messageId: 'm1', channel: 'manual', status: 'queued', waLink: 'https://wa.me/1?text=x', remindersSent: 1, version: '4' });
    expect(facade.byId('q1')).toMatchObject({ remindersSent: 1, version: '4' });
    expect(facade.byId('q1')?.messages).toEqual([{ id: 'm1', status: 'queued', channel: 'manual', queuedAt: '2026-12-11T09:00:00Z', sentAt: null }]);
  });

  it('remind without a language sends an empty body; the limit and a closed quote surface their codes', async () => {
    const p = facade.remind('q1').catch((e) => e);
    const req = await nextRequest(ctrl, (r) => r.method === 'POST');
    expect(req.request.body).toEqual({});
    req.flush({ code: 'Quote.ReminderLimit', status: 409 }, { status: 409, statusText: 'Conflict' });
    // a 409 re-reads the counters (the quote may have changed), then the error reaches the caller
    await counts();
    expect(((await p) as ApiError).code).toBe('Quote.ReminderLimit');
  });

  it('convert reports wasExpired (spec 22 R8)', async () => {
    const p = facade.convert('q1');
    (await nextRequest(ctrl, (r) => r.method === 'POST' && r.urlWithParams === '/api/v1/quotes/q1/convert')).flush(
      { quoteId: 'q1', quoteNo: 'Q-0001', orderId: 'o1', orderNo: 'ORD-1', customerId: 'c1', customerCreated: false, wasExpired: true, quoteVersion: 4 }, { headers: { ETag: '"4"' } });
    (await nextRequest(ctrl, (r) => r.method === 'GET' && r.urlWithParams === '/api/v1/quotes/q1')).flush({ ...open({ status: 'converted', version: 4 }), followUpAt: null, orderId: 'o1' });
    await counts({ new: 0, converted: 1 });
    expect((await p).wasExpired).toBe(true);
  });

  it('winLoss reads the report for a range (default: no params) and fills a missing rate from the counts', async () => {
    const p = api.winLoss({ from: '2026-06-10', to: '2026-12-10' });
    const req = await nextRequest(ctrl, (r) => r.url === '/api/v1/insights/quotes/win-loss');
    expect(req.request.params.get('from')).toBe('2026-06-10');
    expect(req.request.params.get('to')).toBe('2026-12-10');
    req.flush({
      from: '2026-06-10', to: '2026-12-10',
      totals: { created: 11, converted: 1, lost: 4, open: 6, expired: 1, winRatePct: 20, convertedValue: 856, lostValue: 0, avgDaysToConvert: 3 },
      byReason: [{ code: 'price', ar: 'السعر غالي', en: 'Price too high', count: 2, value: 0, pct: 50 }, { code: 'unknown', ar: 'غير معروف', en: 'Unknown', count: 2, value: 0, pct: 50 }],
      bySource: [{ source: 'contact', created: 10, converted: 0, lost: 4, winRatePct: 0 }, { source: 'configurator', created: 1, converted: 1, lost: 0 }],
      byMonth: [{ month: '2026-12', created: 11, converted: 1, lost: 4, winRatePct: 20 }],
    });
    const r = await p;
    expect(r.totals).toMatchObject({ created: 11, winRatePct: 20, convertedValue: 856, avgDaysToConvert: 3 });
    expect(r.byReason.map((x) => x.code)).toEqual(['price', 'unknown']);
    expect(r.bySource[1].winRatePct).toBe(100);
    const bare = api.winLoss();
    const r2 = await nextRequest(ctrl, (x) => x.url === '/api/v1/insights/quotes/win-loss');
    expect(r2.request.params.keys()).toEqual([]);
    r2.flush({ from: 'a', to: 'b' });
    expect((await bare).byMonth).toEqual([]);
  });

  it('the settings section: PUT /settings/quotes with the API field names and If-Match, the document keeps the short names', async () => {
    const md = TestBed.inject(MasterDataApi);
    const p = md.saveQuotes({ id: 'main', sizes: { minW: 60, maxW: 120, minH: 180, maxH: 260 }, presets: [], contact: { phone: '1', whatsapp: '2', email: 'a@b.co' }, version: '5' }, { validDays: 30, followupDays: 3, expiringDays: 4, reminderMax: 1 });
    const req = await nextRequest(ctrl, (r) => r.method === 'PUT' && r.urlWithParams === '/api/v1/settings/quotes');
    expect(req.request.headers.get('If-Match')).toBe('"5"');
    expect(req.request.body).toEqual({ quoteValidDays: 30, quoteFollowupDays: 3, quoteExpiringDays: 4, quoteReminderMax: 1 });
    req.flush({ sizes: { minW: 60, maxW: 120, minH: 180, maxH: 260 }, presets: [], contact: { phone: '1', whatsapp: '2', email: 'a@b.co' }, production: { workingDays: [0], hoursPerDay: 8 }, quotes: { validDays: 30, followupDays: 3, expiringDays: 4, reminderMax: 1 }, version: 6 });
    expect((await p).quotes).toEqual({ validDays: 30, followupDays: 3, expiringDays: 4, reminderMax: 1 });
  });
});
