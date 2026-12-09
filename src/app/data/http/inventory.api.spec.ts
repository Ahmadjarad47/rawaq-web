import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { I18n } from '../../core/i18n/i18n.service';
import { PurchasingFacade } from '../../features/admin/purchasing/purchasing.facade';
import { StockFacade } from '../../features/admin/stock/stock.facade';
import { VouchersFacade } from '../../features/admin/vouchers/vouchers.facade';
import { ApiError } from './api-client';
import { CRM_ERR_MESSAGES } from './crm.errors';
import { INVENTORY_ERR_MESSAGES, inventoryErrorText, isInventoryConflict, stockUsage } from './inventory.errors';
import { InventoryApi } from './inventory.api';
import { moveRow, poDetail, poRow, stockRow, voucherDetail, voucherRow } from './inventory.testing';
import { poFromDto, stockFromDto, voucherFromDto } from './inventory.mapper';
import { provideInventoryHttp } from './inventory.providers';
import { nextRequest } from './testing';

const page = <T>(items: T[]) => ({ items, page: 1, pageSize: 200, total: items.length });
const created = { status: 201, statusText: 'Created' };

describe('inventory over the API', () => {
  let ctrl: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideInventoryHttp()] });
    ctrl = TestBed.inject(HttpTestingController);
  });
  const stockFacade = () => TestBed.inject(StockFacade);
  /** the stock list re-read after a command that moves stock */
  const flushStock = async (...rows: ReturnType<typeof stockRow>[]) => (await nextRequest(ctrl, (r) => r.url === '/api/v1/stock')).flush(page(rows));

  describe('stock', () => {
    it('load reads every page of /stock (name order, 200 a page) and keeps uuid ids, min and versions', async () => {
      const f = stockFacade();
      const p = f.load();
      const req = await nextRequest(ctrl, (r) => r.url === '/api/v1/stock');
      expect(req.request.params.get('pageSize')).toBe('200');
      expect(req.request.params.get('sort')).toBe('name');
      req.flush(page([stockRow(), stockRow({ id: 'k2', qty: 0, minQty: 50, version: 4 })]));
      await p;
      expect(f.items().map((k) => [k.id, k.min, k.version])).toEqual([['k1', 60, '3'], ['k2', 50, '4']]);
      expect(f.alerts().map((k) => k.id)).toEqual(['k2']);
    });

    it('a movement is ONE POST /stock-moves (no PUT /stock, no second write); the item keeps the server balance and version, clamped is reported', async () => {
      const f = stockFacade();
      f.setLocal([stockFromDto(stockRow())]);
      const p = f.move({ id: 'client', itemId: 'k1', kind: 'out', qty: 500, date: '2026-12-07', ref: 'ISS-1' });
      const req = await nextRequest(ctrl, (r) => r.method === 'POST' && r.url === '/api/v1/stock-moves');
      expect(req.request.body).toEqual({ itemId: 'k1', kind: 'out', qty: 500, date: '2026-12-07', ref: 'ISS-1', note: null });
      expect(req.request.headers.has('If-Match')).toBe(false);
      req.flush({ move: moveRow({ qty: 500, delta: -100, balanceAfter: 0 }), item: { id: 'k1', qty: 0, level: 'out', version: 4 }, clamped: true }, created);
      const r = await p;
      expect(r).toMatchObject({ clamped: true });
      expect(r?.move.delta).toBe(-100);
      expect(f.byId('k1')).toMatchObject({ qty: 0, version: '4' });
      ctrl.verify(); // nothing else was written
    });

    it('a failed move maps the problem code to words; a stale one re-reads the stock', async () => {
      const f = stockFacade();
      f.setLocal([stockFromDto(stockRow())]);
      const p = f.move({ id: 'x', itemId: 'k1', kind: 'in', qty: 5, date: '2026-12-07' });
      (await nextRequest(ctrl, (r) => r.method === 'POST')).flush({ code: 'StockItem.Inactive', title: 't' }, { status: 422, statusText: 'Unprocessable' });
      const e = await p.catch((x) => x);
      expect(ApiError.from(e).code).toBe('StockItem.Inactive');
      expect(f.errorText(e)).toBe(TestBed.inject(I18n).t('inv.err.itemInactive'));
      ctrl.verify();
    });

    it('save: an existing item is a PUT with If-Match and without the quantity; a new item POSTs openingQty', async () => {
      const f = stockFacade();
      f.setLocal([stockFromDto(stockRow())]);
      const upd = f.save({ ...f.items()[0], cost: 1.5, qty: 100 });
      const put = await nextRequest(ctrl, (r) => r.method === 'PUT' && r.url === '/api/v1/stock/k1');
      expect(put.request.headers.get('If-Match')).toBe('"3"');
      expect(put.request.body).not.toHaveProperty('qty');
      expect(put.request.body).toMatchObject({ minQty: 60, cost: 1.5, materialKey: 'profile_white' });
      put.flush(stockRow({ cost: 1.5, version: 4 }), { headers: { ETag: '"4"' } });
      expect(await upd).toMatchObject({ cost: 1.5, version: '4' });

      const nu = f.save({ id: 'client-1', name: 'جديد', category: 'board', unit: 'لوح', qty: 25, min: 5, cost: 9, active: true });
      const post = await nextRequest(ctrl, (r) => r.method === 'POST' && r.url === '/api/v1/stock');
      expect(post.request.body).toMatchObject({ name: 'جديد', minQty: 5, openingQty: 25 });
      post.flush(stockRow({ id: 'k99', name: 'جديد', qty: 25, minQty: 5, cost: 9, version: 1 }), { ...created, headers: { ETag: '"1"' } });
      expect(await nu).toMatchObject({ id: 'k99', qty: 25 });
      expect(f.items().map((k) => k.id)).toEqual(['k99', 'k1']);
    });

    it('remove: 409 StockItem.InUse keeps the row and says how many records use it', async () => {
      const f = stockFacade();
      f.setLocal([stockFromDto(stockRow())]);
      const p = f.remove('k1');
      const req = await nextRequest(ctrl, (r) => r.method === 'DELETE' && r.url === '/api/v1/stock/k1');
      expect(req.request.headers.get('If-Match')).toBe('"3"');
      req.flush({ code: 'StockItem.InUse', title: 't', usage: [{ source: 'stock-moves', n: 4 }, { source: 'bom-lines', n: 2 }] }, { status: 409, statusText: 'Conflict' });
      const e = await p.catch((x) => x);
      expect(stockUsage(e)).toBe(6);
      expect(f.errorText(e)).toContain('6');
      expect(f.byId('k1')).toBeDefined(); // not removed locally; InUse is not a stale state so no reload
      ctrl.verify();
    });

    it('item history is ONE cursor page at a time (itemId + limit, no loop): the next page asks with after=nextCursor', async () => {
      const f = stockFacade();
      const p = f.movesPage('k1');
      const first = await nextRequest(ctrl, (r) => r.url === '/api/v1/stock-moves');
      expect(first.request.params.get('itemId')).toBe('k1');
      expect(first.request.params.get('limit')).toBe('50');
      expect(first.request.params.has('after')).toBe(false);
      first.flush({ items: [moveRow()], nextCursor: 'c1', hasMore: true });
      const r1 = await p;
      expect(r1.items.map((m) => m.id)).toEqual(['m1']);
      expect(r1).toMatchObject({ hasMore: true, nextCursor: 'c1' });
      await new Promise((r) => setTimeout(r));
      ctrl.verify(); // the facade did NOT follow the cursor by itself
      const p2 = f.movesPage('k1', r1.nextCursor);
      const second = await nextRequest(ctrl, (r) => r.url === '/api/v1/stock-moves');
      expect(second.request.params.get('after')).toBe('c1');
      second.flush({ items: [moveRow({ id: 'm0', kind: 'in', qty: 100, delta: 100, balanceAfter: 100 })], nextCursor: null, hasMore: false });
      expect(await p2).toMatchObject({ items: [{ id: 'm0' }], hasMore: false, nextCursor: null });
    });

    it('the ledger limit is capped at the API maximum (200)', async () => {
      const api = TestBed.inject(InventoryApi);
      const p = api.movesPage({ limit: 5000 });
      const req = await nextRequest(ctrl, (r) => r.url === '/api/v1/stock-moves');
      expect(req.request.params.get('limit')).toBe('200');
      req.flush({ items: [], nextCursor: null, hasMore: false });
      await p;
    });

    it('summary, low stock, suppliers and the CSV export hit their endpoints', async () => {
      const api = TestBed.inject(InventoryApi);
      const s = api.stockSummary();
      (await nextRequest(ctrl, (r) => r.url === '/api/v1/stock/summary')).flush({ count: 14, value: 2000, low: 3, out: 1 });
      expect(await s).toEqual({ count: 14, value: 2000, low: 3, out: 1 });
      const l = api.lowStock(10);
      const low = await nextRequest(ctrl, (r) => r.url === '/api/v1/stock/low');
      expect(low.request.params.get('limit')).toBe('10');
      low.flush([stockRow({ qty: 0, level: 'out' })]);
      expect((await l)[0].min).toBe(60);
      const su = api.suppliers();
      (await nextRequest(ctrl, (r) => r.url === '/api/v1/stock/suppliers')).flush(['أ', 'ب']);
      expect(await su).toEqual(['أ', 'ب']);
      const c = api.stockCsv({ level: 'low', q: ' فيلم ' });
      const csv = await nextRequest(ctrl, (r) => r.url === '/api/v1/stock/export');
      expect(csv.request.params.get('level')).toBe('low');
      expect(csv.request.params.get('q')).toBe('فيلم');
      csv.flush('﻿name,qty\n');
      expect(await c).toContain('name,qty');
    });
  });

  describe('vouchers', () => {
    const loaded = () => { const f = TestBed.inject(VouchersFacade); f.setLocal([voucherFromDto(voucherRow())]); return f; };

    it('the list rows carry the numbers and totals; openDetail reads the lines once', async () => {
      const f = TestBed.inject(VouchersFacade);
      const p = f.load();
      const req = await nextRequest(ctrl, (r) => r.url === '/api/v1/vouchers');
      expect(req.request.params.get('pageSize')).toBe('200');
      req.flush(page([voucherRow()]));
      await p;
      expect(f.items()[0]).toMatchObject({ no: 'ISS-0009', orderNo: 'ORD-2026-00004', lines: [] });
      const d = f.openDetail('v1');
      (await nextRequest(ctrl, (r) => r.url === '/api/v1/vouchers/v1')).flush(voucherDetail(), { headers: { ETag: '"5"' } });
      expect((await d)?.lines).toHaveLength(2);
      expect(await f.openDetail('v1')).toBeDefined(); // cached: no second GET
      ctrl.verify();
    });

    it('issue is ONE POST /issue with If-Match and issuedBy; the answer replaces the voucher and the stock is re-read', async () => {
      const f = loaded();
      const p = f.issue(f.items()[0], 'مستودع');
      const req = await nextRequest(ctrl, (r) => r.method === 'POST' && r.url === '/api/v1/vouchers/v1/issue');
      expect(req.request.headers.get('If-Match')).toBe('"5"');
      expect(req.request.body).toEqual({ issuedBy: 'مستودع' });
      req.flush(voucherDetail({ status: 'issued', issuedBy: 'مستودع', version: 6 }), { headers: { ETag: '"6"' } });
      await flushStock(stockRow({ qty: 88 }));
      const r = await p;
      expect(r.ok).toBe(true);
      expect(f.byId('v1')).toMatchObject({ status: 'issued', issuedBy: 'مستودع', version: '6' });
      expect(stockFacade().byId('k1')?.qty).toBe(88);
      ctrl.verify(); // no client-side stock moves
    });

    it('a 422 Voucher.Shortage is a result, not an exception: nothing posted, the short list is the server\'s', async () => {
      const f = loaded();
      const p = f.issue(f.items()[0], 'x');
      const sh = [{ itemId: 'k2', itemName: 'بروفايل PVC رمادي', need: 40, have: 20, short: 20 }];
      (await nextRequest(ctrl, (r) => r.url === '/api/v1/vouchers/v1/issue')).flush({ code: 'Voucher.Shortage', title: 't', shortages: sh }, { status: 422, statusText: 'Unprocessable' });
      await flushStock(stockRow());
      const r = await p;
      expect(r).toEqual({ ok: false, shortages: sh });
      expect(f.byId('v1')?.status).toBe('draft');
      ctrl.verify();
    });

    it('create with issueNow is one atomic POST (issueNow:true) that stores the issued voucher with its server number', async () => {
      const f = TestBed.inject(VouchersFacade);
      const p = f.create({ id: 'client', no: '', date: '2026-12-07', lines: [{ itemId: 'k1', qty: 12 }], status: 'draft' }, true, 'مستودع');
      const req = await nextRequest(ctrl, (r) => r.method === 'POST' && r.url === '/api/v1/vouchers');
      expect(req.request.body).toEqual({ orderId: null, date: '2026-12-07', note: null, lines: [{ itemId: 'k1', qty: 12 }], issueNow: true, issuedBy: 'مستودع' });
      req.flush(voucherDetail({ id: 'v7', no: 'ISS-0010', status: 'issued', version: 1 }), { ...created, headers: { ETag: '"1"' } });
      await flushStock(stockRow());
      const r = await p;
      expect(r.ok && r.voucher.no).toBe('ISS-0010');
      expect(f.items().map((v) => v.id)).toEqual(['v7']);
    });

    it('cancel of an issued voucher is one POST /cancel (the server returns the quantities) and re-reads the stock; a draft cancel does not', async () => {
      const f = TestBed.inject(VouchersFacade);
      f.setLocal([voucherFromDto(voucherRow({ status: 'issued' })), voucherFromDto(voucherRow({ id: 'v2', no: 'ISS-0008' }))]);
      const p = f.cancel(f.byId('v1')!);
      const req = await nextRequest(ctrl, (r) => r.method === 'POST' && r.url === '/api/v1/vouchers/v1/cancel');
      expect(req.request.headers.get('If-Match')).toBe('"5"');
      req.flush(voucherDetail({ status: 'cancelled', version: 6 }), { headers: { ETag: '"6"' } });
      await flushStock(stockRow({ qty: 100 }));
      expect((await p).status).toBe('cancelled');
      const d = f.cancel(f.byId('v2')!);
      (await nextRequest(ctrl, (r) => r.url === '/api/v1/vouchers/v2/cancel')).flush(voucherDetail({ id: 'v2', status: 'cancelled', version: 6 }), { headers: { ETag: '"6"' } });
      expect((await d).status).toBe('cancelled');
      ctrl.verify();
    });

    it('update PUTs the lines with If-Match; delete sends If-Match; a 409 NotDraft re-reads the list', async () => {
      const f = loaded();
      const up = f.update({ ...voucherFromDto(voucherDetail()), version: undefined });
      const put = await nextRequest(ctrl, (r) => r.method === 'PUT' && r.url === '/api/v1/vouchers/v1');
      expect(put.request.headers.get('If-Match')).toBe('"5"'); // the stored version
      put.flush(voucherDetail({ version: 6 }), { headers: { ETag: '"6"' } });
      expect((await up).version).toBe('6');
      const rm = f.remove('v1');
      const del = await nextRequest(ctrl, (r) => r.method === 'DELETE' && r.url === '/api/v1/vouchers/v1');
      expect(del.request.headers.get('If-Match')).toBe('"6"');
      del.flush({ code: 'Voucher.NotDraft', title: 't' }, { status: 409, statusText: 'Conflict' });
      // the conflict makes the facade re-read the list before the command rejects
      (await nextRequest(ctrl, (r) => r.url === '/api/v1/vouchers')).flush(page([voucherRow({ status: 'issued', version: 7 })]));
      const e = await rm.catch((x) => x);
      expect(f.errorText(e)).toBe(TestBed.inject(I18n).t('inv.err.voucherNotDraft'));
      expect(f.byId('v1')?.status).toBe('issued');
    });
  });

  describe('purchase orders', () => {
    const summary = { openCount: 2, openValue: 1500, byStatus: { draft: 1, sent: 1, received: 1, cancelled: 0 } };
    const flushSummary = async (body: object = summary) => (await nextRequest(ctrl, (r) => r.url === '/api/v1/purchase-orders/summary')).flush(body);
    const loaded = (over = {}) => { const f = TestBed.inject(PurchasingFacade); f.setLocal([poFromDto(poRow(over))]); return f; };

    it('load reads the list and the summary (KPIs come from the server)', async () => {
      const f = TestBed.inject(PurchasingFacade);
      const p = f.load();
      (await nextRequest(ctrl, (r) => r.url === '/api/v1/purchase-orders')).flush(page([poRow(), poRow({ id: 'po2', no: 'PO-0002', status: 'sent' })]));
      await flushSummary();
      await p;
      expect(f.sorted().map((x) => x.no)).toEqual(['PO-0003', 'PO-0002']);
      expect([f.openCount(), f.openValue()]).toEqual([2, 1500]);
    });

    it('send, receive and cancel are single POSTs with If-Match; receive then re-reads the stock (the server posted the moves)', async () => {
      const f = loaded();
      const s = f.send(f.items()[0]);
      const send = await nextRequest(ctrl, (r) => r.method === 'POST' && r.url === '/api/v1/purchase-orders/po1/send');
      expect(send.request.headers.get('If-Match')).toBe('"2"');
      send.flush(poDetail({ status: 'sent', version: 3 }), { headers: { ETag: '"3"' } });
      await flushSummary();
      expect((await s)?.status).toBe('sent');

      const r = f.receive(f.byId('po1')!);
      const rec = await nextRequest(ctrl, (x) => x.method === 'POST' && x.url === '/api/v1/purchase-orders/po1/receive');
      expect(rec.request.headers.get('If-Match')).toBe('"3"');
      rec.flush(poDetail({ status: 'received', version: 4 }), { headers: { ETag: '"4"' } });
      await flushSummary();
      await flushStock(stockRow({ qty: 400 }));
      await r;
      expect(f.byId('po1')).toMatchObject({ status: 'received', version: '4' });
      expect(stockFacade().byId('k1')?.qty).toBe(400);

      const g = loaded({ id: 'po5', no: 'PO-0005' });
      const c = g.cancel(g.byId('po5')!);
      (await nextRequest(ctrl, (x) => x.url === '/api/v1/purchase-orders/po5/cancel')).flush(poDetail({ id: 'po5', status: 'cancelled', version: 3 }), { headers: { ETag: '"3"' } });
      await flushSummary();
      expect((await c)?.status).toBe('cancelled');
      ctrl.verify(); // no stock/move writes from the client
    });

    it('applySuggestions is ONE POST {includeBom} that stores the drafts the server created', async () => {
      const f = TestBed.inject(PurchasingFacade);
      const p = f.applySuggestions(true);
      const req = await nextRequest(ctrl, (r) => r.method === 'POST' && r.url === '/api/v1/purchase-orders/suggestions/apply');
      expect(req.request.body).toEqual({ includeBom: true });
      req.flush([poDetail({ id: 'n1', no: 'PO-0010' }), poDetail({ id: 'n2', no: 'PO-0011', supplier: '' })], created);
      await flushSummary();
      expect((await p).map((x) => x.no)).toEqual(['PO-0010', 'PO-0011']);
      expect(f.items()).toHaveLength(2);
      ctrl.verify();
    });

    it('NothingToSuggest rejects with its code; the suggestions preview maps the lines', async () => {
      const f = TestBed.inject(PurchasingFacade);
      const p = f.applySuggestions(false);
      (await nextRequest(ctrl, (r) => r.method === 'POST')).flush({ code: 'PurchaseOrder.NothingToSuggest', title: 't' }, { status: 422, statusText: 'Unprocessable' });
      expect(ApiError.from(await p.catch((e) => e)).code).toBe('PurchaseOrder.NothingToSuggest');
      const s = f.suggestions(true);
      const req = await nextRequest(ctrl, (r) => r.url === '/api/v1/purchase-orders/suggestions');
      expect(req.request.params.get('includeBom')).toBe('true');
      req.flush([{ supplier: 'ديكور بلس', total: 870, lines: [{ itemId: 'k4', itemName: 'فيلم', unit: 'متر', qty: 300, unitCost: 2.9, reason: 'low' }] }]);
      expect((await s)[0].lines[0]).toMatchObject({ itemId: 'k4', reason: 'low' });
    });

    it('save routes by whether the server knows the order: POST for a new draft (server number), PUT with If-Match for a stored one; openDetail reads the lines', async () => {
      const f = loaded();
      const d = f.openDetail('po1');
      (await nextRequest(ctrl, (r) => r.url === '/api/v1/purchase-orders/po1')).flush(poDetail(), { headers: { ETag: '"2"' } });
      expect((await d)?.lines).toHaveLength(2);
      const upd = f.save({ ...f.byId('po1')!, notes: 'مستعجل' });
      const put = await nextRequest(ctrl, (r) => r.method === 'PUT' && r.url === '/api/v1/purchase-orders/po1');
      expect(put.request.headers.get('If-Match')).toBe('"2"');
      expect(put.request.body).toMatchObject({ supplier: 'ديكور بلس', notes: 'مستعجل' });
      put.flush(poDetail({ notes: 'مستعجل', version: 3 }), { headers: { ETag: '"3"' } });
      await flushSummary();
      expect(await upd).toMatchObject({ version: '3', notes: 'مستعجل' });

      const nu = f.save({ id: 'po-temp', supplier: 'س', date: '2026-12-07', expectedDate: '2026-12-14', lines: [{ itemId: 'k1', qty: 5, unitCost: 2 }], status: 'draft' });
      const post = await nextRequest(ctrl, (r) => r.method === 'POST' && r.url === '/api/v1/purchase-orders');
      post.flush(poDetail({ id: 'po9', no: 'PO-0012', version: 1 }), { ...created, headers: { ETag: '"1"' } });
      await flushSummary();
      expect(await nu).toMatchObject({ id: 'po9', no: 'PO-0012' });
    });

    it('delete sends If-Match and drops the row; a stale write re-reads the list', async () => {
      const f = loaded();
      const p = f.remove('po1');
      const req = await nextRequest(ctrl, (r) => r.method === 'DELETE' && r.url === '/api/v1/purchase-orders/po1');
      expect(req.request.headers.get('If-Match')).toBe('"2"');
      req.flush(null, { status: 204, statusText: 'No Content' });
      await flushSummary();
      await p;
      expect(f.items()).toHaveLength(0);

      const g = loaded();
      const s = g.send(g.items()[0]).catch((e) => e);
      (await nextRequest(ctrl, (r) => r.url === '/api/v1/purchase-orders/po1/send')).flush({ code: 'Concurrency.Stale', title: 't' }, { status: 412, statusText: 'Precondition Failed' });
      (await nextRequest(ctrl, (r) => r.url === '/api/v1/purchase-orders')).flush(page([poRow({ status: 'sent', version: 9 })]));
      await flushSummary();
      expect(isInventoryConflict(await s)).toBe(true);
      expect(g.byId('po1')).toMatchObject({ status: 'sent', version: '9' });
    });
  });
});

describe('inventory error words', () => {
  const i18n = () => { const x = TestBed.inject(I18n); x.add(CRM_ERR_MESSAGES); x.add(INVENTORY_ERR_MESSAGES); return x; };
  beforeEach(() => TestBed.configureTestingModule({}));
  const err = (status: number, code: string, body: object = {}) => new ApiError(status, code, 't', '', { code, ...body });

  it('known codes have ar and en words and a shortage lists the short items', () => {
    const x = i18n();
    for (const code of ['StockItem.Inactive', 'Voucher.NotDraft', 'PurchaseOrder.InvalidTransition', 'PurchaseOrder.SupplierRequired', 'PurchaseOrder.NoLines', 'PurchaseOrder.NothingToSuggest']) {
      x.lang.set('ar'); const ar = inventoryErrorText(err(409, code), x);
      x.lang.set('en'); const en = inventoryErrorText(err(409, code), x);
      expect(ar).not.toBe(en);
      expect(`${ar}${en}`).not.toContain('inv.err.');
    }
    x.lang.set('en');
    const t = inventoryErrorText(err(422, 'Voucher.Shortage', { shortages: [{ itemId: 'k1', itemName: 'Profile', need: 200, have: 100, short: 100 }] }), x);
    expect(t).toContain('Profile: need 200, have 100, short 100');
  });
  it('400 field messages and unknown codes fall back to the server text', () => {
    const x = i18n();
    expect(inventoryErrorText(new ApiError(400, 'Validation', 'bad', '', { errors: { 'lines[0].qty': ['الكمية مطلوبة'] } }), x)).toBe('الكمية مطلوبة');
    expect(inventoryErrorText(new ApiError(500, 'Boom', 'title', 'detail'), x)).toBe('detail');
  });
  it('stale = 412/428, conflict adds 409/404', () => {
    expect(isInventoryConflict(err(412, 'Concurrency.Stale'))).toBe(true);
    expect(isInventoryConflict(err(409, 'Voucher.NotDraft'))).toBe(true);
    expect(isInventoryConflict(err(422, 'Voucher.Shortage'))).toBe(false);
  });
});

