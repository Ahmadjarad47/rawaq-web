import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { I18n } from '../../core/i18n/i18n.service';
import { OrdersFacade } from '../../features/admin/orders/orders.facade';
import { ApiError } from './api-client';
import { OrdersApi } from './orders.api';
import { CRM_ERR_MESSAGES } from './crm.errors';
import { ORDER_ERR_MESSAGES, orderErrorText, paymentMax } from './orders.errors';
import { orderFromDto } from './orders.mapper';
import { provideOrdersHttp } from './orders.providers';
import { detail, listRow } from './orders.testing';
import { nextRequest } from './testing';

const countsBody = { all: 2, pending: 0, inProgress: 1, completed: 0, cancelled: 0, overdue: 1, stages: [0, 1, 1, 0, 0, 0] };

describe('OrdersFacade over the API', () => {
  let ctrl: HttpTestingController;
  let facade: OrdersFacade;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideOrdersHttp()] });
    ctrl = TestBed.inject(HttpTestingController);
    facade = TestBed.inject(OrdersFacade);
  });
  /** a fully loaded order (lines + payments) in the store */
  const seed = (over = {}) => { facade.setLocal([orderFromDto(detail(over))]); return facade.items()[0]; };

  /** the orders screen opened: ONE server page + the counters */
  const openPage = async (rows: object[] = [listRow()], total = rows.length) => {
    const p = facade.openList();
    (await nextRequest(ctrl, (r) => r.url === '/api/v1/orders')).flush({ items: rows, page: 1, pageSize: 10, total });
    (await nextRequest(ctrl, (r) => r.url === '/api/v1/orders/counts')).flush(countsBody);
    await p;
  };

  it('load() reads ONE bounded page of ACTIVE orders (nearest due first, with lines + payments) and the counters; it never loops over the table', async () => {
    const p = facade.load();
    const list = await nextRequest(ctrl, (r) => r.url === '/api/v1/orders');
    expect(list.request.params.get('active')).toBe('true');
    expect(list.request.params.get('sort')).toBe('due');
    expect(list.request.params.get('include')).toBe('items,payments');
    expect(list.request.params.get('page')).toBe('1');
    expect(list.request.params.get('pageSize')).toBe('200');
    const d = detail();
    // 150k orders on the server: the facade still asks once
    list.flush({
      items: [{ ...listRow(), items: d.items, payments: d.payments }, { ...listRow({ id: 'o2', no: 'ORD-2026-00002', status: 'pending', statusKey: 'pending', stage: 0 }), items: [], payments: [] }],
      page: 1, pageSize: 200, total: 150000,
    });
    (await nextRequest(ctrl, (r) => r.url === '/api/v1/orders/counts')).flush(countsBody);
    await p;
    expect(facade.items().map((o) => o.no)).toEqual(['ORD-2026-00001', 'ORD-2026-00002']);
    expect(facade.statusCounts()).toEqual({ all: 2, pending: 0, in_progress: 1, completed: 0, cancelled: 0, overdue: 1 });
    expect(facade.stageCounts()).toEqual([0, 1, 1, 0, 0, 0]);
    expect(facade.byId('o1')?.payments[0].id).toBe('pay1');
    await new Promise((r) => setTimeout(r));
    ctrl.verify(); // no page 2, no per-order GET
  });

  it('the list screen reads ONE server page without lines/payments; the API total drives the paginator and the counters come from /orders/counts', async () => {
    const p = facade.openList();
    const list = await nextRequest(ctrl, (r) => r.url === '/api/v1/orders');
    expect(list.request.params.get('status')).toBe('all');
    expect(list.request.params.get('sort')).toBe('newest');
    expect(list.request.params.get('page')).toBe('1');
    expect(list.request.params.get('pageSize')).toBe('10');
    expect(list.request.params.has('include')).toBe(false);
    expect(list.request.params.has('q')).toBe(false);
    list.flush({ items: [listRow(), listRow({ id: 'o2', no: 'ORD-2026-00002' })], page: 1, pageSize: 10, total: 150000 });
    (await nextRequest(ctrl, (r) => r.url === '/api/v1/orders/counts')).flush({ ...countsBody, all: 150000 });
    await p;
    expect(facade.pager.total()).toBe(150000);
    expect(facade.pager.rows().map((o) => o.id)).toEqual(['o1', 'o2']);
    expect(facade.statusCounts().all).toBe(150000);
    await new Promise((r) => setTimeout(r));
    ctrl.verify();
  });

  it('a filter / search / sort change goes back to page 1 and refetches one page with the query params; the same query sends nothing', async () => {
    await openPage([listRow()], 95);
    const pg = facade.pager.setPage(3, 25);
    const r1 = await nextRequest(ctrl, (r) => r.url === '/api/v1/orders');
    expect(r1.request.params.get('page')).toBe('4');
    expect(r1.request.params.get('pageSize')).toBe('25');
    r1.flush({ items: [listRow()], page: 4, pageSize: 25, total: 95 });
    await pg;
    const q = facade.pager.setQuery({ status: 'in_progress', pay: 'unpaid', q: ' منى ', sort: 'due' });
    const r2 = await nextRequest(ctrl, (r) => r.url === '/api/v1/orders');
    expect(r2.request.params.get('page')).toBe('1');
    expect(r2.request.params.get('pageSize')).toBe('25');
    expect(r2.request.params.get('status')).toBe('in-progress');
    expect(r2.request.params.get('pay')).toBe('unpaid');
    expect(r2.request.params.get('q')).toBe('منى');
    expect(r2.request.params.get('sort')).toBe('due');
    r2.flush({ items: [listRow()], page: 1, pageSize: 25, total: 1 });
    await q;
    expect(facade.pager.pageIndex()).toBe(0);
    await facade.pager.setQuery({ status: 'in_progress' }); // unchanged: no request
    ctrl.verify();
  });

  it('a live event refresh re-reads the CURRENT page (and the counters) only', async () => {
    await openPage([listRow()], 95);
    const pg = facade.pager.setPage(2, 10);
    (await nextRequest(ctrl, (r) => r.url === '/api/v1/orders')).flush({ items: [listRow()], page: 3, pageSize: 10, total: 95 });
    await pg;
    const p = facade.refresh();
    const again = await nextRequest(ctrl, (r) => r.url === '/api/v1/orders');
    expect(again.request.params.get('page')).toBe('3');
    again.flush({ items: [listRow({ version: 8 })], page: 3, pageSize: 10, total: 95 });
    (await nextRequest(ctrl, (r) => r.url === '/api/v1/orders/counts')).flush(countsBody);
    await p;
    expect(facade.pager.rows()[0].version).toBe('8');
    await new Promise((r) => setTimeout(r));
    ctrl.verify();
  });

  it('a page that no longer exists (rows deleted elsewhere) falls back to the last page', async () => {
    await openPage([listRow()], 25);
    const pg = facade.pager.setPage(2, 10);
    (await nextRequest(ctrl, (r) => r.url === '/api/v1/orders')).flush({ items: [], page: 3, pageSize: 10, total: 5 });
    const last = await nextRequest(ctrl, (r) => r.url === '/api/v1/orders');
    expect(last.request.params.get('page')).toBe('1');
    last.flush({ items: [listRow()], page: 1, pageSize: 10, total: 5 });
    await pg;
    expect(facade.pager.pageIndex()).toBe(0);
  });

  it('forCustomer and ensure are targeted calls: /orders?customerId= (one page) and GET /orders/{id} only for the ids not cached', async () => {
    const p = facade.forCustomer('c9');
    const req = await nextRequest(ctrl, (r) => r.url === '/api/v1/orders');
    expect(req.request.params.get('customerId')).toBe('c9');
    expect(req.request.params.get('pageSize')).toBe('50');
    req.flush({ items: [listRow({ customerId: 'c9' })], page: 1, pageSize: 50, total: 1 });
    expect((await p).map((o) => o.customerId)).toEqual(['c9']);
    seed();
    const e = facade.ensure(['o1', 'o77', undefined]);
    (await nextRequest(ctrl, (r) => r.url === '/api/v1/orders/o77')).flush(detail({ id: 'o77', no: 'ORD-77' }));
    await e;
    expect(facade.byId('o77')?.no).toBe('ORD-77');
    ctrl.verify();
  });

  it('a refresh keeps the detail-only fields (notes, phone, quote, lines) of rows whose version did not change', async () => {
    facade.setLocal([orderFromDto(detail())]);
    await openPage([listRow()]);
    expect(facade.byId('o1')).toMatchObject({ notes: 'ملاحظة', customerPhone: '+965 9977 1020', quote: { id: 'q1', no: 'Q-0001' } });
    expect(facade.byId('o1')?.items).toHaveLength(1);
  });

  it('applyState (an inspection / job moved the order) patches stage, status and version and re-reads the counts', async () => {
    const o = seed();
    facade.applyState({ id: o.id, stage: 3, status: 'in_progress', version: '9' });
    expect(facade.byId('o1')).toMatchObject({ stage: 3, status: 'in_progress', version: '9' });
    expect(facade.byId('o1')?.items).toHaveLength(1);
    (await nextRequest(ctrl, (r) => r.url === '/api/v1/orders/counts')).flush(countsBody);
    await new Promise((r) => setTimeout(r));
    ctrl.verify();
  });

  it('setStage PATCHes with If-Match and the stage, stores the order the server answered with and refreshes the counts', async () => {
    const o = seed();
    const p = facade.setStage(o, 4);
    const req = await nextRequest(ctrl, (r) => r.method === 'PATCH' && r.url === '/api/v1/orders/o1/stage');
    expect(req.request.headers.get('If-Match')).toBe('"7"');
    expect(req.request.body).toEqual({ stage: 4 });
    req.flush(detail({ stage: 4, version: 8 }), { headers: { ETag: '"8"' } });
    (await nextRequest(ctrl, (r) => r.url === '/api/v1/orders/counts')).flush(countsBody);
    const saved = await p;
    expect(saved).toMatchObject({ stage: 4, version: '8' });
    expect(facade.byId('o1')).toMatchObject({ stage: 4, version: '8' });
  });

  it('cancel and reopen POST to their endpoints with If-Match', async () => {
    const o = seed();
    const c = facade.cancel(o);
    const r1 = await nextRequest(ctrl, (r) => r.method === 'POST' && r.url === '/api/v1/orders/o1/cancel');
    expect(r1.request.headers.get('If-Match')).toBe('"7"');
    r1.flush(detail({ status: 'cancelled', statusKey: 'cancelled', version: 8 }), { headers: { ETag: '"8"' } });
    (await nextRequest(ctrl, (r) => r.url === '/api/v1/orders/counts')).flush(countsBody);
    expect((await c).status).toBe('cancelled');
    const re = facade.reopen(facade.byId('o1')!);
    const r2 = await nextRequest(ctrl, (r) => r.method === 'POST' && r.url === '/api/v1/orders/o1/reopen');
    expect(r2.request.headers.get('If-Match')).toBe('"8"');
    r2.flush(detail({ version: 9 }), { headers: { ETag: '"9"' } });
    (await nextRequest(ctrl, (r) => r.url === '/api/v1/orders/counts')).flush(countsBody);
    expect((await re).status).toBe('in_progress');
  });

  it('issueInvoice POSTs /invoice with If-Match, keeps the number and re-reads the order (fresh version)', async () => {
    const o = seed();
    const p = facade.issueInvoice(o);
    const req = await nextRequest(ctrl, (r) => r.method === 'POST' && r.url === '/api/v1/orders/o1/invoice');
    expect(req.request.headers.get('If-Match')).toBe('"7"');
    req.flush({ invoiceNo: 'INV-2026-00012', invoicedAt: '2026-12-08T08:00:00Z' }, { headers: { ETag: '"8"' } });
    (await nextRequest(ctrl, (r) => r.method === 'GET' && r.url === '/api/v1/orders/o1')).flush(
      detail({ invoiceNo: 'INV-2026-00012', invoicedAt: '2026-12-08T08:00:00Z', version: 8 }), { headers: { ETag: '"8"' } });
    expect(await p).toMatchObject({ invoiceNo: 'INV-2026-00012', invoicedAt: '2026-12-08T08:00:00Z', version: '8' });
    expect(facade.byId('o1')).toMatchObject({ invoiceNo: 'INV-2026-00012', version: '8' });
  });

  it('issueInvoice on a cancelled order rejects with the API error and leaves the order without a number', async () => {
    const o = seed();
    const p = facade.issueInvoice(o).catch((e: unknown) => e);
    const req = await nextRequest(ctrl, (r) => r.method === 'POST' && r.url === '/api/v1/orders/o1/invoice');
    req.flush({ code: 'Order.Cancelled', title: 'x', detail: 'الطلب ملغى' }, { status: 409, statusText: 'Conflict' });
    // a 409 means our rows are stale: the facade re-reads them before rejecting
    for (let i = 0; i < 8; i++) {
      for (const r of ctrl.match(() => true)) r.flush(r.request.url.endsWith('/counts') ? countsBody : { items: [], page: 1, pageSize: 10, total: 0 });
      await new Promise((r) => setTimeout(r));
    }
    expect(await p).toMatchObject({ status: 409, code: 'Order.Cancelled' });
    expect(facade.byId('o1')?.invoiceNo).toBeUndefined();
  });

  it('addPayment POSTs the payment (paidOn/method) and keeps the server payment ids; removePayment DELETEs by id', async () => {
    const o = seed();
    const p = facade.addPayment(o, { amount: 50, date: '2026-12-07', method: 'cash' });
    const req = await nextRequest(ctrl, (r) => r.method === 'POST' && r.url === '/api/v1/orders/o1/payments');
    expect(req.request.headers.get('If-Match')).toBe('"7"');
    expect(req.request.body).toEqual({ amount: 50, paidOn: '2026-12-07', method: 'cash', note: null });
    const two = detail({
      paid: 150, due: 31.5, version: 8,
      payments: [{ id: 'pay1', amount: 100, paidOn: '2026-11-25', method: 'knet' }, { id: 'pay2', amount: 50, paidOn: '2026-12-07', method: 'cash' }],
    });
    req.flush(two, { status: 201, statusText: 'Created', headers: { ETag: '"8"' } });
    (await nextRequest(ctrl, (r) => r.url === '/api/v1/orders/counts')).flush(countsBody);
    const added = await p;
    expect(added.payments.map((x) => x.id)).toEqual(['pay1', 'pay2']);
    expect(facade.byId('o1')?.server?.paid).toBe(150);

    const d = facade.removePayment(added, added.payments[1]);
    const del = await nextRequest(ctrl, (r) => r.method === 'DELETE' && r.url === '/api/v1/orders/o1/payments/pay2');
    expect(del.request.headers.get('If-Match')).toBe('"8"');
    del.flush(detail({ version: 9 }), { headers: { ETag: '"9"' } });
    (await nextRequest(ctrl, (r) => r.url === '/api/v1/orders/counts')).flush(countsBody);
    expect((await d).payments.map((x) => x.id)).toEqual(['pay1']);
  });

  it('create POSTs the draft (no line ids), stores the 201 order and shows its number', async () => {
    const p = facade.create({ customerId: 'c1', site: 'فيلا', dueDate: '2027-01-15', items: [{ productId: 'p1', qty: 3, unitPrice: 60.5, color: 'oak', width: 90, height: 210 }] });
    const req = await nextRequest(ctrl, (r) => r.method === 'POST' && r.url === '/api/v1/orders');
    expect(req.request.body).toEqual({ customerId: 'c1', site: 'فيلا', dueDate: '2027-01-15', notes: null, items: [{ productId: 'p1', qty: 3, unitPrice: 60.5, color: 'oak', width: 90, height: 210 }] });
    req.flush(detail({ id: 'o9', no: 'ORD-2026-00029', stage: 0, status: 'pending', version: 1 }), { status: 201, statusText: 'Created', headers: { ETag: '"1"' } });
    (await nextRequest(ctrl, (r) => r.url === '/api/v1/orders/counts')).flush(countsBody);
    const o = await p;
    expect(o).toMatchObject({ id: 'o9', no: 'ORD-2026-00029', version: '1' });
    expect(facade.byId('o9')).toBeTruthy();
  });

  it('update PUTs the draft with the kept line ids and If-Match', async () => {
    const o = seed();
    const p = facade.update(o, { customerId: 'c1', site: 'موقع جديد', dueDate: '2027-02-01', items: o.items });
    const req = await nextRequest(ctrl, (r) => r.method === 'PUT' && r.url === '/api/v1/orders/o1');
    expect(req.request.headers.get('If-Match')).toBe('"7"');
    expect((req.request.body as { items: { id: string }[] }).items[0].id).toBe('i1');
    req.flush(detail({ site: 'موقع جديد', version: 8 }), { headers: { ETag: '"8"' } });
    (await nextRequest(ctrl, (r) => r.url === '/api/v1/orders/counts')).flush(countsBody);
    expect((await p).site).toBe('موقع جديد');
  });

  it('a 412 reloads the list (fresh versions) and rejects so the caller can toast', async () => {
    const o = seed();
    await openPage();
    const p = facade.setStage(o, 3).catch((e) => e);
    (await nextRequest(ctrl, (r) => r.method === 'PATCH')).flush({ code: 'Concurrency.Stale', title: 't' }, { status: 412, statusText: 'Precondition Failed' });
    (await nextRequest(ctrl, (r) => r.method === 'GET' && r.url === '/api/v1/orders')).flush({ items: [listRow({ stage: 3, version: 9 })], page: 1, pageSize: 200, total: 1 });
    (await nextRequest(ctrl, (r) => r.url === '/api/v1/orders/counts')).flush(countsBody);
    const e = (await p) as ApiError;
    expect(e.status).toBe(412);
    await new Promise((r) => setTimeout(r));
    expect(facade.pager.rows()[0]).toMatchObject({ stage: 3, version: '9' });
    expect(facade.byId('o1')).toMatchObject({ stage: 3, version: '9' });
    expect(facade.errorText(e)).toBe(TestBed.inject(I18n).t('orders.err.stale'));
  });

  it('delete sends If-Match and drops the order; a 409 HasPayments keeps it and says why', async () => {
    const o = seed();
    await openPage();
    const p = facade.remove(o.id);
    const req = await nextRequest(ctrl, (r) => r.method === 'DELETE' && r.url === '/api/v1/orders/o1');
    expect(req.request.headers.get('If-Match')).toBe('"7"');
    req.flush({ code: 'Order.HasPayments', title: 't' }, { status: 409, statusText: 'Conflict' });
    // a 409 means the rows are stale: the list is re-read before the rejection reaches the caller
    (await nextRequest(ctrl, (r) => r.method === 'GET' && r.url === '/api/v1/orders')).flush({ items: [listRow()], page: 1, pageSize: 200, total: 1 });
    (await nextRequest(ctrl, (r) => r.url === '/api/v1/orders/counts')).flush(countsBody);
    const f = await p.then(() => null, (e: ApiError) => e);
    expect(f?.code).toBe('Order.HasPayments');
    expect(facade.byId('o1')).toBeTruthy();
    ctrl.match(() => true);

    const o2 = seed();
    const p2 = facade.remove(o2.id);
    (await nextRequest(ctrl, (r) => r.method === 'DELETE')).flush(null, { status: 204, statusText: 'No Content' });
    (await nextRequest(ctrl, (r) => r.url === '/api/v1/orders/counts')).flush(countsBody);
    await p2;
    (await nextRequest(ctrl, (r) => r.method === 'GET' && r.url === '/api/v1/orders')).flush({ items: [], page: 1, pageSize: 10, total: 0 }); // the open page is re-read after the delete
    await new Promise((r) => setTimeout(r));
    expect(facade.byId('o1')).toBeUndefined();
  });

  it('save() of a stage move (delivery/production/quality) is routed to the stage command; anything else is refused', async () => {
    const o = seed();
    const p = facade.save({ ...o, stage: 5 });
    const req = await nextRequest(ctrl, (r) => r.method === 'PATCH' && r.url === '/api/v1/orders/o1/stage');
    expect(req.request.body).toEqual({ stage: 5 });
    req.flush(detail({ stage: 5, status: 'completed', version: 8 }), { headers: { ETag: '"8"' } });
    (await nextRequest(ctrl, (r) => r.url === '/api/v1/orders/counts')).flush(countsBody);
    expect((await p).status).toBe('completed');
    await expect(facade.save({ ...facade.items()[0], site: 'x' })).rejects.toThrow();
  });

  it('exportCsv asks the server for the same filters (status kebab-cased) and returns its text', async () => {
    const p = facade.exportCsv({ status: 'in_progress', pay: 'unpaid', q: ' منى ', sort: 'due' });
    const req = await nextRequest(ctrl, (r) => r.url === '/api/v1/orders/export');
    expect(req.request.params.get('status')).toBe('in-progress');
    expect(req.request.params.get('pay')).toBe('unpaid');
    expect(req.request.params.get('q')).toBe('منى');
    expect(req.request.params.get('sort')).toBe('due');
    req.flush('﻿id,customer\r\nORD-2026-00001,منى');
    expect(await p).toContain('ORD-2026-00001');
  });

  it('exportCsv with the default tab sends no status / pay filter', async () => {
    const p = facade.exportCsv({ status: 'all', pay: 'all', sort: 'newest' });
    const req = await nextRequest(ctrl, (r) => r.url === '/api/v1/orders/export');
    expect(req.request.params.has('status')).toBe(false);
    expect(req.request.params.has('pay')).toBe(false);
    req.flush('x');
    await p;
  });

  it('OrdersApi.detail takes the version from the ETag header', async () => {
    const api = TestBed.inject(OrdersApi);
    const p = api.detail('o1');
    (await nextRequest(ctrl, (r) => r.url === '/api/v1/orders/o1')).flush(detail({ version: 3 }), { headers: { ETag: '"4"' } });
    expect((await p).version).toBe('4');
  });
});

describe('orderErrorText', () => {
  const i18n = (): I18n => { TestBed.configureTestingModule({}); const i = TestBed.inject(I18n); i.add(CRM_ERR_MESSAGES); i.add(ORDER_ERR_MESSAGES); i.lang.set('en'); return i; };
  const err = (status: number, code: string, body: object = {}) => new ApiError(status, code, 't', 'تفصيل', { code, ...body });
  it('maps the order problem codes to our words (ar + en) and shows the payment max / usage', () => {
    const t = i18n();
    expect(orderErrorText(err(409, 'Order.Cancelled'), t)).toBe(t.t('orders.err.cancelled'));
    expect(orderErrorText(err(409, 'Order.HasPayments'), t)).toBe(t.t('orders.err.hasPayments'));
    expect(orderErrorText(err(422, 'Order.CustomerInactive'), t)).toBe(t.t('orders.err.customerInactive'));
    expect(orderErrorText(err(422, 'Order.TotalBelowPaid'), t)).toBe(t.t('orders.err.totalBelowPaid'));
    expect(orderErrorText(err(422, 'Order.PaymentExceedsDue', { max: 31.5 }), t)).toContain('31.500');
    expect(orderErrorText(err(409, 'Order.InUse', { usage: [{ source: 'vouchers', n: 2 }] }), t)).toContain('2');
    expect(orderErrorText(err(412, 'Concurrency.Stale'), t)).toBe(t.t('orders.err.stale'));
    expect(orderErrorText(err(400, 'Validation', { errors: { 'items[0].qty': ['الكمية غير صحيحة'] } }), t)).toBe('الكمية غير صحيحة');
    expect(orderErrorText(err(500, 'Boom'), t)).toBe('تفصيل');
    expect(orderErrorText(err(403, 'Forbidden'), t)).toBe(t.t('crm.err.forbidden'));
  });
  it('paymentMax reads the problem extension', () => {
    expect(paymentMax(err(422, 'Order.PaymentExceedsDue', { max: 12.25 }))).toBe(12.25);
    expect(paymentMax(err(422, 'Order.PaymentExceedsDue', { max: '12.250' }))).toBe(12.25);
    expect(paymentMax(err(422, 'Order.PaymentExceedsDue'))).toBeUndefined();
  });
});
