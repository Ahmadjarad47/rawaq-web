import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { SnapshotAdapter } from '../../features/ai/snapshot.adapter';
import { EtaService } from '../../features/ai/eta.service';
import { provideCatalogHttp } from './catalog.providers';
import { InsightsApi } from './insights.api';
import { nextRequest } from './testing';

const etaBody = {
  today: '2026-12-07', stock: { film_walnut: 0, film_oak: 260 }, minStock: { film_walnut: 150 }, openOrdersLoad: 9,
  stations: { cutting: 14, assembly: 10, finishing: 12, packing: 20 }, minutesPerDoor: { cutting: 18, assembly: 40, finishing: 30, packing: 12 },
};
const quality = { kpis: { total: 9, firstPassYield: 56, rejects: 1, reworks: 3, passes: 5 }, pareto: [] };
const zeroProfit = { revenue: 0, cost: 0, profit: 0, marginPct: 0, ordersCosted: 0, ordersMissingCost: 0 };

describe('InsightsApi', () => {
  let ctrl: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    ctrl = TestBed.inject(HttpTestingController);
  });

  it('a report revalidates with its ETag: the second read sends If-None-Match and a 304 keeps the body already held', async () => {
    const api = TestBed.inject(InsightsApi);
    const p1 = api.quality();
    const r1 = await nextRequest(ctrl, (r) => r.url === '/api/v1/insights/quality');
    expect(r1.request.headers.has('If-None-Match')).toBe(false);
    r1.flush(quality, { headers: { ETag: '"h-abc"' } });
    expect((await p1).kpis.firstPassYield).toBe(56);

    const p2 = api.quality();
    const r2 = await nextRequest(ctrl, (r) => r.url === '/api/v1/insights/quality');
    expect(r2.request.headers.get('If-None-Match')).toBe('"h-abc"');
    r2.flush(null, { status: 304, statusText: 'Not Modified' });
    expect((await p2).kpis.firstPassYield).toBe(56);

    const p3 = api.quality();
    const r3 = await nextRequest(ctrl, (r) => r.url === '/api/v1/insights/quality');
    r3.flush({ ...quality, kpis: { ...quality.kpis, firstPassYield: 60 } }, { headers: { ETag: '"h-def"' } });
    expect((await p3).kpis.firstPassYield).toBe(60);
    ctrl.verify();
  });

  it('different queries are cached apart (period / date range)', async () => {
    const api = TestBed.inject(InsightsApi);
    const a = api.profit('all');
    (await nextRequest(ctrl, (r) => r.url === '/api/v1/insights/profit')).flush(
      { period: 'all', from: null, stats: zeroProfit, byType: [], byCustomer: [] },
      { headers: { ETag: '"p-all"' } },
    );
    await a;
    const b = api.profit('month');
    const r = await nextRequest(ctrl, (x) => x.url === '/api/v1/insights/profit');
    expect(r.request.params.get('period')).toBe('month');
    expect(r.request.params.get('customerLimit')).toBe('8');
    expect(r.request.headers.has('If-None-Match')).toBe(false);
    r.flush({ period: 'month', from: '2026-12-01', stats: zeroProfit, byType: [], byCustomer: [] });
    await b;
    const q = api.quality('2026-11-01', '2026-11-30');
    const qr = await nextRequest(ctrl, (x) => x.url === '/api/v1/insights/quality');
    expect(qr.request.params.get('from')).toBe('2026-11-01');
    expect(qr.request.params.get('to')).toBe('2026-11-30');
    qr.flush(quality);
    await q;
  });

  it('the monthly revenue asks for the number of months and the delivery KPIs for a date', async () => {
    const api = TestBed.inject(InsightsApi);
    const m = api.monthly(6, '2026-12');
    const mr = await nextRequest(ctrl, (r) => r.url === '/api/v1/insights/revenue/monthly');
    expect(mr.request.params.get('months')).toBe('6');
    expect(mr.request.params.get('end')).toBe('2026-12');
    mr.flush([{ month: '2026-12', sales: '5', collected: 1 }]);
    expect(await m).toEqual([{ month: '2026-12', sales: 5, collected: 1 }]);
    const d = api.delivery('2026-12-02');
    const dr = await nextRequest(ctrl, (r) => r.url === '/api/v1/insights/delivery');
    expect(dr.request.params.get('date')).toBe('2026-12-02');
    dr.flush({ today: 1, week: 2, failed: 0, open: 3, weekStart: '2026-11-29' });
    expect((await d).open).toBe(3);
  });
});

describe('ETA over the public snapshot (no stock, no orders)', () => {
  let ctrl: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideCatalogHttp()] });
    ctrl = TestBed.inject(HttpTestingController);
  });

  it('SnapshotAdapter reads ONE anonymous GET /public/eta-snapshot and merges it with the client constants', async () => {
    const a = TestBed.inject(SnapshotAdapter);
    expect(a.ready()).toBe(false);
    const p = a.load();
    const req = await nextRequest(ctrl, (r) => r.url === '/api/v1/public/eta-snapshot');
    expect(req.request.method).toBe('GET');
    expect(req.request.headers.has('Authorization')).toBe(false);
    req.flush(etaBody);
    await p;
    expect(a.ready()).toBe(true);
    const s = a.snapshot();
    expect(s.stock['film_walnut']).toBe(0);
    expect(s.openOrdersLoad).toBe(9);
    expect(s.bomPerDoor).toBeDefined();
    expect(s.supplierLeadDays['hinges']).toBeGreaterThan(0);
    await a.load(); // idempotent: no second request
    ctrl.verify();
  });

  it('EtaService.load never asks for stock or orders; the walnut shortage from the snapshot delays the estimate', async () => {
    const eta = TestBed.inject(EtaService);
    const p = eta.load();
    const requests: string[] = [];
    for (let i = 0; i < 30; i++) {
      for (const r of ctrl.match(() => true)) {
        requests.push(r.request.url);
        if (r.request.url.endsWith('/public/eta-snapshot')) r.flush(etaBody);
        else r.flush([]);
      }
      await new Promise((r) => setTimeout(r));
    }
    await p;
    expect(requests.some((u) => /\/(stock|orders)/.test(u))).toBe(false);
    expect(requests).toContain('/api/v1/public/eta-snapshot');
    const res = eta.estimate({ type: 'WPC', family: 'plain', color: 'walnut', qty: 2 } as never);
    expect(res.available).toBe(false);
  });

  it('an unreachable API keeps the engine defaults and still becomes ready (the page is not blocked)', async () => {
    const a = TestBed.inject(SnapshotAdapter);
    const p = a.load();
    (await nextRequest(ctrl, (r) => r.url === '/api/v1/public/eta-snapshot')).flush({ title: 'down' }, { status: 503, statusText: 'x' });
    await p;
    expect(a.ready()).toBe(true);
    expect(a.snapshot().stock).toEqual({});
  });
});
