import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { MarginApi } from './margin.api';
import { MasterDataApi } from './masterdata.api';
import { nextRequest } from './testing';
import { settingsFromDto } from './masterdata.mapper';
import { DEFAULT_MARGIN } from '../../domain/accounting/margin-watch';

const driver = { stockItemId: 'i1', name: 'بروفايل', unit: 'متر', oldCost: 2, newCost: 2.5, changedAt: '2026-12-10T08:00:00Z', source: 'manual', sourceRef: null, impactPerDoor: 15 };
const row = {
  kind: 'quote', docId: 'q1', docNo: 'Q-0001', lineId: 'l1', lineNo: 1, customerName: 'زبون', productId: 'p1', productName: 'باب', color: null, width: 90, height: 210, qty: 1,
  price: 100, unitCost: 85, margin: 15, marginBefore: 30, minMargin: 25, lossKwd: 10, reason: 'materials', drivers: [driver], status: 'new', stage: null, docAt: '2026-12-09T08:00:00Z',
};

describe('MarginApi', () => {
  let ctrl: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    ctrl = TestBed.inject(HttpTestingController);
  });

  it('reads the watch with the filters and the page and keeps the rows with their drivers', async () => {
    const p = TestBed.inject(MarginApi).watch({ kind: 'order', maxMargin: 20, sort: 'impact', page: 2, pageSize: 25 });
    const req = await nextRequest(ctrl, (r) => r.url === '/api/v1/insights/margin-watch');
    expect(req.request.params.get('kind')).toBe('order');
    expect(req.request.params.get('maxMargin')).toBe('20');
    expect(req.request.params.get('sort')).toBe('impact');
    expect(req.request.params.get('page')).toBe('2');
    expect(req.request.params.get('pageSize')).toBe('25');
    req.flush({ items: [row, { ...row, drivers: undefined, docNo: 'Q-0002' }], page: 2, pageSize: 25, total: 27 });
    const r = await p;
    expect(r.total).toBe(27);
    expect(r.items[0].drivers[0].impactPerDoor).toBe(15);
    expect(r.items[1].drivers).toEqual([]);
    ctrl.verify();
  });

  it('reads the summary', async () => {
    const p = TestBed.inject(MarginApi).summary();
    const req = await nextRequest(ctrl, (r) => r.url === '/api/v1/insights/margin-watch/summary');
    req.flush({ below: 3, quotes: 1, orders: 2, uncosted: 1, lossKwd: 18.75, minMargin: 25, worst: { margin: 9.09, docNo: 'ORD-2026-00002' }, lastCostChangeAt: null });
    const s = await p;
    expect(s.below).toBe(3);
    expect(s.worst?.docNo).toBe('ORD-2026-00002');
    ctrl.verify();
  });

  it('reads the price history of one item and the global one', async () => {
    const api = TestBed.inject(MarginApi);
    const h = api.costHistory('i1', 2, 20);
    const req = await nextRequest(ctrl, (r) => r.url === '/api/v1/stock/i1/cost-history');
    expect(req.request.params.get('page')).toBe('2');
    req.flush({ items: [{ oldCost: 2, newCost: 2.5, changePct: 25, source: 'po-receive', sourceRef: 'PO-0001', changedAt: '2026-12-10T08:00:00Z', changedByName: null }], page: 2, pageSize: 20, total: 21 });
    expect((await h).items[0].sourceRef).toBe('PO-0001');

    const g = api.costChanges({ from: '2026-12-01', to: '2026-12-11' });
    const greq = await nextRequest(ctrl, (r) => r.url === '/api/v1/insights/cost-changes');
    expect(greq.request.params.get('from')).toBe('2026-12-01');
    greq.flush({ items: [], page: 1, pageSize: 50, total: 0 });
    expect((await g).total).toBe(0);
    ctrl.verify();
  });
});

describe('margin settings', () => {
  it('the settings document carries the margin section over the defaults', () => {
    const dto = { sizes: { minW: 60, maxW: 120, minH: 180, maxH: 260 }, presets: [], contact: { phone: '1', whatsapp: '1', email: 'a@b.c' }, production: { workingDays: [0], hoursPerDay: 8 } };
    expect(settingsFromDto(dto).margin).toBeUndefined();
    expect(settingsFromDto({ ...dto, margin: { minMarginPercent: 35 } }).margin).toEqual({ ...DEFAULT_MARGIN, minMarginPercent: 35 });
  });

  it('PUT /settings/margin carries the document version in If-Match', async () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const ctrl = TestBed.inject(HttpTestingController);
    const cur = settingsFromDto({ sizes: { minW: 60, maxW: 120, minH: 180, maxH: 260 }, presets: [], contact: { phone: '1', whatsapp: '1', email: 'a@b.c' }, production: { workingDays: [0], hoursPerDay: 8 }, version: '7' });
    const p = TestBed.inject(MasterDataApi).saveMargin(cur, { minMarginPercent: 30, lookbackDays: 45, costFromReceipt: false });
    const req = await nextRequest(ctrl, (r) => r.method === 'PUT' && r.url === '/api/v1/settings/margin');
    expect(req.request.headers.get('If-Match')).toBe('"7"');
    expect(req.request.body).toEqual({ minMarginPercent: 30, lookbackDays: 45, costFromReceipt: false });
    req.flush({ sizes: cur.sizes, presets: [], contact: cur.contact, production: cur.production, margin: { minMarginPercent: 30, lookbackDays: 45, costFromReceipt: false }, version: 8 });
    expect((await p).margin?.lookbackDays).toBe(45);
    ctrl.verify();
  });
});
