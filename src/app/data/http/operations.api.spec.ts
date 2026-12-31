import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18n } from '../../core/i18n/i18n.service';
import { DeliveryFacade } from '../../features/admin/delivery/delivery.facade';
import { OrdersFacade } from '../../features/admin/orders/orders.facade';
import { ProductionFacade } from '../../features/admin/production/production.facade';
import { QualityFacade } from '../../features/admin/quality/quality.facade';
import { ApiError } from './api-client';
import { OPS_ERR_MESSAGES, isOpsConflict, isOpsStale, opsErrorText, teamUsage } from './operations.errors';
import { stationFromDto } from './operations.mapper';
import { provideOperationsHttp, jobsWindow } from './operations.providers';
import { inspectionRow, jobRow, loadBody, qualityQueueRow, queueBody, stationRow, teamRow } from './operations.testing';
import { orderFromDto } from './orders.mapper';
import { provideOrdersHttp } from './orders.providers';
import { detail } from './orders.testing';
import { nextRequest } from './testing';

const created = { status: 201, statusText: 'Created' };
const countsBody = { all: 1, pending: 0, inProgress: 1, completed: 0, cancelled: 0, overdue: 0, stages: [0, 0, 1, 0, 0, 0] };

describe('operations over the API', () => {
  let ctrl: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideOperationsHttp(), provideOrdersHttp()] });
    ctrl = TestBed.inject(HttpTestingController);
  });
  const flushProblem = (req: Awaited<ReturnType<typeof nextRequest>>, status: number, code: string, extra: object = {}) =>
    req.flush({ code, title: 't', ...extra }, { status, statusText: 'err', headers: { 'Content-Type': 'application/problem+json' } });
  const orders = () => TestBed.inject(OrdersFacade);
  const seedOrder = (over = {}) => { orders().setLocal([orderFromDto(detail(over))]); };
  const settle = () => new Promise((r) => setTimeout(r));

  describe('production', () => {
    const facade = () => TestBed.inject(ProductionFacade);
    /** the plan is read with ONE GET /production/load and ONE GET /production/queue */
    const flushPlan = async () => {
      const load = await nextRequest(ctrl, (r) => r.url === '/api/v1/production/load');
      expect(load.request.params.get('days')).toBe('14');
      load.flush(loadBody());
      (await nextRequest(ctrl, (r) => r.url === '/api/v1/production/queue')).flush(queueBody());
    };

    it('load reads the stations; the plan uses the server load grid, queue and capacity (nothing is computed client-side)', async () => {
      const f = facade();
      const p = f.load();
      (await nextRequest(ctrl, (r) => r.url === '/api/v1/stations')).flush([stationRow({ id: 's3', sortOrder: 2 }), stationRow()]);
      await p;
      expect(f.stations().map((s) => s.id)).toEqual(['s1', 's3']);
      const rp = f.refreshPlan();
      await flushPlan();
      await rp;
      expect(f.plan()?.queue.map((r) => r.orderNo)).toEqual(['ORD-2026-00001', 'ORD-2026-00002']);
      expect(f.capacity()).toBe(12);
      ctrl.verify();
    });

    it('a new station is POSTed (no version, no sortOrder), the answer replaces the local draft and the plan is re-read', async () => {
      const f = facade();
      const p = f.saveStation({ id: 'client-1', name: ' الدهان ', kind: 'finishing', doorsPerDay: 10, active: true });
      const req = await nextRequest(ctrl, (r) => r.method === 'POST' && r.url === '/api/v1/stations');
      expect(req.request.body).toEqual({ name: 'الدهان', nameEn: null, kind: 'finishing', doorsPerDay: 10, active: true });
      expect(req.request.headers.has('If-Match')).toBe(false);
      req.flush(stationRow({ id: 's9', name: 'الدهان', kind: 'finishing', doorsPerDay: 10, sortOrder: 4, version: 1 }), { ...created, headers: { ETag: '"1"' } });
      await flushPlan();
      expect(await p).toMatchObject({ id: 's9', version: '1' });
      expect(f.items().map((s) => s.id)).toEqual(['s9']);
    });

    it('editing sends PUT with If-Match from the version; the answer replaces the row (new ETag) and the capacity is re-read', async () => {
      const f = facade();
      f.setLocal([stationFromDto(stationRow())]);
      const p = f.saveStation({ ...f.items()[0], doorsPerDay: 9 });
      const req = await nextRequest(ctrl, (r) => r.method === 'PUT' && r.url === '/api/v1/stations/s1');
      expect(req.request.headers.get('If-Match')).toBe('"2"');
      expect(req.request.body).toMatchObject({ doorsPerDay: 9, sortOrder: 0 });
      req.flush(stationRow({ doorsPerDay: 9, version: 3 }), { headers: { ETag: '"3"' } });
      await flushPlan();
      expect(await p).toMatchObject({ doorsPerDay: 9, version: '3' });
      expect(f.byId('s1')?.version).toBe('3');
    });

    it('a stale edit (412) reloads the stations and the plan and says so; 400 InvalidCapacity maps to words and reloads nothing', async () => {
      const f = facade();
      f.setLocal([stationFromDto(stationRow())]);
      const p = f.saveStation({ ...f.items()[0], doorsPerDay: 9 }).catch((e) => e);
      flushProblem(await nextRequest(ctrl, (r) => r.method === 'PUT'), 412, 'Concurrency.Stale');
      (await nextRequest(ctrl, (r) => r.method === 'GET' && r.url === '/api/v1/stations')).flush([stationRow({ doorsPerDay: 20, version: 5 })]);
      await flushPlan();
      const e = await p;
      expect(isOpsStale(e)).toBe(true);
      expect(f.errorText(e)).toBe(TestBed.inject(I18n).t('ops.err.stale'));
      expect(f.byId('s1')).toMatchObject({ doorsPerDay: 20, version: '5' });

      const q = f.saveStation({ ...f.items()[0], doorsPerDay: 0 }).catch((x) => x);
      flushProblem(await nextRequest(ctrl, (r) => r.method === 'PUT'), 400, 'Station.InvalidCapacity');
      expect(f.errorText(await q)).toBe(TestBed.inject(I18n).t('ops.err.capacity'));
      await settle();
      ctrl.verify();
    });

    it('delete sends If-Match, removes the row and re-reads the plan', async () => {
      const f = facade();
      f.setLocal([stationFromDto(stationRow())]);
      const p = f.removeStation(f.items()[0]);
      const req = await nextRequest(ctrl, (r) => r.method === 'DELETE' && r.url === '/api/v1/stations/s1');
      expect(req.request.headers.get('If-Match')).toBe('"2"');
      req.flush(null, { status: 204, statusText: 'No Content' });
      await flushPlan();
      await p;
      expect(f.items()).toEqual([]);
    });

    it('starting production (stage 0 -> 1) is the orders stage command (PATCH with If-Match), not a station write', async () => {
      seedOrder({ stage: 0, status: 'pending', statusKey: 'pending' });
      const o = orders().items()[0];
      const p = orders().setStage(o, 1);
      const req = await nextRequest(ctrl, (r) => r.method === 'PATCH' && r.url === '/api/v1/orders/o1/stage');
      expect(req.request.body).toEqual({ stage: 1 });
      expect(req.request.headers.get('If-Match')).toBe('"7"');
      req.flush(detail({ stage: 1, version: 8 }), { headers: { ETag: '"8"' } });
      (await nextRequest(ctrl, (r) => r.url === '/api/v1/orders/counts')).flush(countsBody);
      expect((await p).stage).toBe(1);
    });

    it('the answer to "tell the customer?" travels with the stage; a no is sent as false, not left out', async () => {
      seedOrder({ stage: 0, status: 'pending', statusKey: 'pending' });
      const p = orders().setStage(orders().items()[0], 1, false);
      const req = await nextRequest(ctrl, (r) => r.method === 'PATCH' && r.url === '/api/v1/orders/o1/stage');
      expect(req.request.body).toEqual({ stage: 1, notifyCustomer: false });
      req.flush(detail({ stage: 1, version: 8 }), { headers: { ETag: '"8"' } });
      (await nextRequest(ctrl, (r) => r.url === '/api/v1/orders/counts')).flush(countsBody);
      await p;
    });
  });

  describe('quality', () => {
    const facade = () => TestBed.inject(QualityFacade);
    const draft = {
      id: 'client-qi', orderId: 'o1', date: '2026-12-07', inspector: 'أحمد', outcome: 'rework' as const, defectsCount: 1,
      results: [{ itemId: 'dim-size', pass: true }, { itemId: 'surf-clean', pass: false, note: 'خدش' }],
    };

    it('the history is ONE server page of /inspections (no results: the KPIs and the Pareto are /insights/quality); the queue and the order checklist have their own endpoints', async () => {
      const f = facade();
      const p = f.load();
      const req = await nextRequest(ctrl, (r) => r.url === '/api/v1/inspections');
      expect(req.request.params.has('include')).toBe(false);
      expect(req.request.params.get('page')).toBe('1');
      expect(req.request.params.get('pageSize')).toBe('10');
      req.flush({ items: [inspectionRow({ results: null }), inspectionRow({ id: 'qi0', date: '2026-12-01', outcome: 'pass', defectsCount: 0, results: [] })], page: 1, pageSize: 10, total: 2 });
      await p;
      expect(f.historyPager.total()).toBe(2);
      expect(f.history().map((i) => i.id)).toEqual(['qi1', 'qi0']);
      const rp = f.refreshReport();
      const ins = await nextRequest(ctrl, (r) => r.url === '/api/v1/insights/quality');
      ins.flush({ kpis: { total: 40, firstPassYield: 56, rejects: 3, reworks: 5, passes: 32 }, pareto: [{ itemCode: 'surf-clean', ar: 'السطح', en: 'Surface', category: 'surface', count: 2, pct: 100 }] });
      await rp;
      expect(f.kpis()).toEqual({ total: 40, firstPassYield: 56, rejects: 3, reworks: 5, passes: 32 }); // server numbers, not derived from the 2 loaded rows
      expect(f.defects().map((d) => [d.item.id, d.count, d.pct])).toEqual([['surf-clean', 2, 100]]);
      const qp = f.refreshQueue();
      (await nextRequest(ctrl, (r) => r.url === '/api/v1/quality/queue')).flush([qualityQueueRow()]);
      await qp;
      expect(f.queue()).toEqual([{ orderId: 'o1', orderNo: 'ORD-2026-00001', customerName: 'منى', doors: 3, dueDate: '2026-12-10', rejects: 1 }]);
      const cp = f.checklist('o1');
      const c = await nextRequest(ctrl, (r) => r.url === '/api/v1/quality/checklist');
      expect(c.request.params.get('orderId')).toBe('o1');
      c.flush([{ code: 'dim-size', ar: 'المقاسات', en: 'Dimensions', category: 'dimension' }]);
      expect(await cp).toEqual([{ id: 'dim-size', ar: 'المقاسات', en: 'Dimensions', category: 'dimension' }]);
    });

    it('the history has no 100-row cap: page 3 of 30000 inspections is page=3 and the total drives the paginator; no other page is read', async () => {
      const f = facade();
      const p = f.load();
      (await nextRequest(ctrl, (r) => r.url === '/api/v1/inspections')).flush({ items: [inspectionRow()], page: 1, pageSize: 10, total: 30000 });
      await p;
      const pg = f.historyPager.setPage(2, 50);
      const req = await nextRequest(ctrl, (r) => r.url === '/api/v1/inspections');
      expect(req.request.params.get('page')).toBe('3');
      expect(req.request.params.get('pageSize')).toBe('50');
      req.flush({ items: [inspectionRow({ id: 'qi51' })], page: 3, pageSize: 50, total: 30000 });
      await pg;
      expect(f.historyPager.total()).toBe(30000);
      expect(f.history().map((i) => i.id)).toEqual(['qi51']);
      await new Promise((r) => setTimeout(r));
      ctrl.verify();
    });

    it('recording is ONE POST /inspections; the order state in the answer is applied to the orders facade (no PATCH /stage), the queue is re-read', async () => {
      seedOrder({ stage: 2 });
      const f = facade();
      const p = f.record(draft);
      const req = await nextRequest(ctrl, (r) => r.method === 'POST' && r.url === '/api/v1/inspections');
      expect(req.request.body).toEqual({
        orderId: 'o1', date: '2026-12-07', inspector: 'أحمد', outcome: 'rework', notes: null,
        results: [{ itemCode: 'dim-size', pass: true, note: null }, { itemCode: 'surf-clean', pass: false, note: 'خدش' }],
      });
      expect(req.request.headers.has('If-Match')).toBe(false);
      req.flush({ inspection: inspectionRow(), order: { id: 'o1', stage: 1, status: 'in-progress', version: 8 } }, { ...created, headers: { ETag: '"1"' } });
      (await nextRequest(ctrl, (r) => r.url === '/api/v1/orders/counts')).flush(countsBody);
      (await nextRequest(ctrl, (r) => r.url === '/api/v1/quality/queue')).flush([]);
      (await nextRequest(ctrl, (r) => r.url === '/api/v1/insights/quality')).flush({ kpis: { total: 1, firstPassYield: 0, rejects: 0, reworks: 1, passes: 0 }, pareto: [] });
      const saved = await p;
      expect(saved).toMatchObject({ id: 'qi1', orderNo: 'ORD-2026-00001', stageAfter: 1 });
      expect(f.items().map((i) => i.id)).toEqual(['qi1']);
      expect(orders().byId('o1')).toMatchObject({ stage: 1, status: 'in_progress', version: '8' });
      await settle();
      ctrl.verify(); // no separate stage write
    });

    it('Inspection.OrderNotInQuality (409) maps to words and re-reads the queue and the orders; NoResults/UnknownItem/DuplicateItem map too', async () => {
      seedOrder({ stage: 3 });
      const f = facade();
      const p = f.record(draft).catch((e) => e);
      flushProblem(await nextRequest(ctrl, (r) => r.method === 'POST'), 409, 'Inspection.OrderNotInQuality');
      (await nextRequest(ctrl, (r) => r.url === '/api/v1/quality/queue')).flush([]);
            (await nextRequest(ctrl, (r) => r.url === '/api/v1/orders/counts')).flush(countsBody);
      const e = await p;
      expect(isOpsConflict(e)).toBe(true);
      const t = TestBed.inject(I18n);
      expect(f.errorText(e)).toBe(t.t('ops.err.orderNotInQuality'));
      for (const [code, key] of [['Inspection.NoResults', 'noResults'], ['Inspection.UnknownItem', 'unknownItem'], ['Inspection.DuplicateItem', 'duplicateItem']]) {
        expect(f.errorText(new ApiError(400, code, 't', ''))).toBe(t.t('ops.err.' + key));
      }
      await settle();
    });
  });

  describe('delivery', () => {
    const facade = () => TestBed.inject(DeliveryFacade);
    const week = () => jobsWindow();
    /** loadAll: the window of jobs, the teams and the waiting list, three GETs */
    /** GET /insights/delivery: the KPIs over all jobs (not just the loaded window) */
    // the board loads a window of days around today: the rows below are of this week
    beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-09T09:00:00Z') }); });
    afterEach(() => { vi.useRealTimers(); });
    const kpis = { today: 1, week: 2, failed: 0, open: 3, weekStart: '2026-12-06' };
    const loadAll = async (f: DeliveryFacade, jobs = [jobRow()], teams = [teamRow()], ready: unknown[] = []) => {
      const p = f.loadAll();
      const j = await nextRequest(ctrl, (r) => r.url === '/api/v1/jobs');
      expect(j.request.params.get('from')).toBe(week().from);
      expect(j.request.params.get('to')).toBe(week().to);
      j.flush(jobs);
      (await nextRequest(ctrl, (r) => r.url === '/api/v1/teams')).flush(teams);
      (await nextRequest(ctrl, (r) => r.url === '/api/v1/jobs/ready-to-schedule')).flush(ready);
      (await nextRequest(ctrl, (r) => r.url === '/api/v1/insights/delivery')).flush(kpis);
      await p;
    };

    it('the board window is 8 weeks (at most the API 62-day range) starting on a Sunday', () => {
      const w = jobsWindow('2026-12-09');
      expect(w.from).toBe('2026-11-22');
      expect(w.to).toBe('2027-01-16');
      expect((Date.parse(w.to) - Date.parse(w.from)) / 86400000 + 1).toBeLessThanOrEqual(62);
    });

    it('loadAll reads the window of jobs, the teams and the waiting list; statuses and the order number are mapped', async () => {
      const f = facade();
      await loadAll(f, [jobRow({ status: 'on-the-way' })], [teamRow()], [{ orderId: 'o2', orderNo: 'ORD-2026-00002', customerName: 'فهد', site: 'مزرعة', dueDate: '2026-12-12', stage: 3, kind: 'delivery' }]);
      expect(f.items()[0]).toMatchObject({ id: 'j1', status: 'on_the_way', orderNo: 'ORD-2026-00001', version: '3' });
      expect(f.teams().map((t) => t.id)).toEqual(['t1']);
      expect(f.ready().map((r) => r.orderNo)).toEqual(['ORD-2026-00002']);
      ctrl.verify();
    });

    it('a week outside the loaded window is read with ?week= and merged (jobs of that week are replaced); a loaded week is not read again', async () => {
      const f = facade();
      await loadAll(f);
      const far = '2027-03-07'; // a Sunday well past the window
      const p = f.ensureWeek(far);
      const req = await nextRequest(ctrl, (r) => r.url === '/api/v1/jobs');
      expect(req.request.params.get('week')).toBe(far);
      req.flush([jobRow({ id: 'j9', date: '2027-03-09' })]);
      await p;
      expect(f.items().map((j) => j.id).sort()).toEqual(['j1', 'j9']);
      await f.ensureWeek(far);
      await f.ensureWeek(week().from);
      ctrl.verify();
    });

    it('scheduling POSTs {orderId, teamId, kind, date, window, address, notes}, stores the server job and re-reads the waiting list', async () => {
      const f = facade();
      await loadAll(f, []);
      const p = f.saveJob({ id: 'client-j', orderId: 'o1', kind: 'delivery', teamId: 't1', date: '2026-12-08', window: 'pm', status: 'planned', address: ' فيلا القرين ', notes: 'بوابة' });
      const req = await nextRequest(ctrl, (r) => r.method === 'POST' && r.url === '/api/v1/jobs');
      expect(req.request.body).toEqual({ orderId: 'o1', teamId: 't1', kind: 'delivery', date: '2026-12-08', window: 'pm', address: 'فيلا القرين', notes: 'بوابة' });
      req.flush(jobRow({ window: 'pm', notes: 'بوابة', version: 1 }), { ...created, headers: { ETag: '"1"' } });
      (await nextRequest(ctrl, (r) => r.url === '/api/v1/jobs/ready-to-schedule')).flush([]);
(await nextRequest(ctrl, (r) => r.url === '/api/v1/insights/delivery')).flush(kpis);
      expect(await p).toMatchObject({ id: 'j1', version: '1', window: 'pm' });
      expect(f.items().map((j) => j.id)).toEqual(['j1']);
    });

    it('editing fields PUTs with If-Match (team, date, window, address, notes) and keeps the new ETag', async () => {
      const f = facade();
      await loadAll(f);
      const p = f.saveJob({ ...f.items()[0], date: '2026-12-09', window: 'pm' });
      const req = await nextRequest(ctrl, (r) => r.method === 'PUT' && r.url === '/api/v1/jobs/j1');
      expect(req.request.headers.get('If-Match')).toBe('"3"');
      expect(req.request.body).toEqual({ teamId: 't1', date: '2026-12-09', window: 'pm', address: 'فيلا القرين', notes: null });
      req.flush(jobRow({ date: '2026-12-09', window: 'pm', version: 4 }), { headers: { ETag: '"4"' } });
      (await nextRequest(ctrl, (r) => r.url === '/api/v1/jobs/ready-to-schedule')).flush([]);
(await nextRequest(ctrl, (r) => r.url === '/api/v1/insights/delivery')).flush(kpis);
      expect(await p).toMatchObject({ date: '2026-12-09', version: '4' });
    });

    it('a status-only change is ONE POST /jobs/{id}/status (no PUT) with on-the-way on the wire and If-Match; a null order changes nothing', async () => {
      seedOrder({ stage: 3 });
      const f = facade();
      await loadAll(f);
      const p = f.saveJob({ ...f.items()[0], status: 'on_the_way' });
      const req = await nextRequest(ctrl, (r) => r.method === 'POST' && r.url === '/api/v1/jobs/j1/status');
      expect(req.request.body).toEqual({ status: 'on-the-way' });
      expect(req.request.headers.get('If-Match')).toBe('"3"');
      req.flush({ job: jobRow({ status: 'on-the-way', version: 4 }), order: null }, { headers: { ETag: '"4"' } });
      (await nextRequest(ctrl, (r) => r.url === '/api/v1/jobs/ready-to-schedule')).flush([]);
(await nextRequest(ctrl, (r) => r.url === '/api/v1/insights/delivery')).flush(kpis);
      expect(await p).toMatchObject({ status: 'on_the_way', version: '4' });
      expect(orders().byId('o1')).toMatchObject({ stage: 3, version: '7' });
      await settle();
      ctrl.verify();
    });

    it('done applies the order the server moved (stage 4) to the orders facade; fields + status = PUT then POST with the PUT ETag', async () => {
      seedOrder({ stage: 3 });
      const f = facade();
      await loadAll(f);
      const p = f.saveJob({ ...f.items()[0], address: 'عنوان جديد', status: 'done' });
      const put = await nextRequest(ctrl, (r) => r.method === 'PUT' && r.url === '/api/v1/jobs/j1');
      put.flush(jobRow({ address: 'عنوان جديد', version: 4 }), { headers: { ETag: '"4"' } });
      const st = await nextRequest(ctrl, (r) => r.method === 'POST' && r.url === '/api/v1/jobs/j1/status');
      expect(st.request.headers.get('If-Match')).toBe('"4"');
      expect(st.request.body).toEqual({ status: 'done' });
      st.flush({ job: jobRow({ status: 'done', completedAt: '2026-12-08T10:00:00Z', version: 5 }), order: { id: 'o1', stage: 4, status: 'in-progress', version: 9 } }, { headers: { ETag: '"5"' } });
      (await nextRequest(ctrl, (r) => r.url === '/api/v1/orders/counts')).flush(countsBody);
      (await nextRequest(ctrl, (r) => r.url === '/api/v1/jobs/ready-to-schedule')).flush([]);
(await nextRequest(ctrl, (r) => r.url === '/api/v1/insights/delivery')).flush(kpis);
      expect(await p).toMatchObject({ status: 'done', completedAt: '2026-12-08T10:00:00Z', version: '5' });
      expect(orders().byId('o1')).toMatchObject({ stage: 4, version: '9' });
      await settle();
      ctrl.verify(); // no PATCH /orders/{id}/stage
    });

    it('delete sends If-Match and drops the job; Job.NotDeletable keeps it and says why', async () => {
      const f = facade();
      await loadAll(f);
      const p = f.deleteJob(f.items()[0]);
      const req = await nextRequest(ctrl, (r) => r.method === 'DELETE' && r.url === '/api/v1/jobs/j1');
      expect(req.request.headers.get('If-Match')).toBe('"3"');
      req.flush(null, { status: 204, statusText: 'No Content' });
      (await nextRequest(ctrl, (r) => r.url === '/api/v1/jobs/ready-to-schedule')).flush([]);
(await nextRequest(ctrl, (r) => r.url === '/api/v1/insights/delivery')).flush(kpis);
      await p;
      expect(f.items()).toEqual([]);
      expect(f.errorText(new ApiError(409, 'Job.NotDeletable', 't', ''))).toBe(TestBed.inject(I18n).t('ops.err.jobNotDeletable'));
    });

    it('a stale job write (412) re-reads the window, the teams, the waiting list and the orders, and rejects with the stale text', async () => {
      const f = facade();
      await loadAll(f);
      const p = f.saveJob({ ...f.items()[0], window: 'pm' }).catch((e) => e);
      flushProblem(await nextRequest(ctrl, (r) => r.method === 'PUT'), 412, 'Concurrency.Stale');
      (await nextRequest(ctrl, (r) => r.url === '/api/v1/jobs')).flush([jobRow({ window: 'pm', version: 9 })]);
      (await nextRequest(ctrl, (r) => r.url === '/api/v1/teams')).flush([teamRow()]);
      (await nextRequest(ctrl, (r) => r.url === '/api/v1/jobs/ready-to-schedule')).flush([]);
(await nextRequest(ctrl, (r) => r.url === '/api/v1/insights/delivery')).flush(kpis);
            (await nextRequest(ctrl, (r) => r.url === '/api/v1/orders/counts')).flush(countsBody);
      const e = await p;
      expect(f.errorText(e)).toBe(TestBed.inject(I18n).t('ops.err.stale'));
      expect(f.byId('j1')).toMatchObject({ window: 'pm', version: '9' });
    });

    it('teams: create POSTs the members, update PUTs with If-Match, delete maps 409 Team.InUse with the job count', async () => {
      const f = facade();
      await loadAll(f, [], []);
      const c = f.saveTeam({ id: 'client-t', name: 'فريق ج', kind: 'delivery', members: ['سالم', ' فهد '], active: true });
      const post = await nextRequest(ctrl, (r) => r.method === 'POST' && r.url === '/api/v1/teams');
      expect(post.request.body).toEqual({ name: 'فريق ج', nameEn: null, kind: 'delivery', members: ['سالم', 'فهد'], active: true });
      post.flush(teamRow({ id: 't7', name: 'فريق ج', members: ['سالم', 'فهد'], version: 1 }), { ...created, headers: { ETag: '"1"' } });
      expect(await c).toMatchObject({ id: 't7', version: '1' });
      const u = f.saveTeam({ ...f.teams()[0], members: ['سالم'] });
      const put = await nextRequest(ctrl, (r) => r.method === 'PUT' && r.url === '/api/v1/teams/t7');
      expect(put.request.headers.get('If-Match')).toBe('"1"');
      put.flush(teamRow({ id: 't7', members: ['سالم'], version: 2 }), { headers: { ETag: '"2"' } });
      expect((await u).version).toBe('2');
      const d = f.removeTeam(f.teams()[0]).catch((e) => e);
      flushProblem(await nextRequest(ctrl, (r) => r.method === 'DELETE' && r.url === '/api/v1/teams/t7'), 409, 'Team.InUse', { usage: [{ source: 'jobs', n: 3 }] });
      // 409 re-reads the loaded window, the teams, the waiting list and the order counters (the orders list is re-read only when a screen loaded it)
      (await nextRequest(ctrl, (r) => r.url === '/api/v1/jobs')).flush([]);
      (await nextRequest(ctrl, (r) => r.url === '/api/v1/teams')).flush([teamRow({ id: 't7', members: ['سالم'], version: 2 })]);
      (await nextRequest(ctrl, (r) => r.url === '/api/v1/jobs/ready-to-schedule')).flush([]);
(await nextRequest(ctrl, (r) => r.url === '/api/v1/insights/delivery')).flush(kpis);
            (await nextRequest(ctrl, (r) => r.url === '/api/v1/orders/counts')).flush(countsBody);
      const e = await d;
      expect(teamUsage(e)).toBe(3);
      expect(f.errorText(e)).toContain('3');
      expect(f.teams().map((t) => t.id)).toEqual(['t7']);
    });
  });
});

describe('opsErrorText', () => {
  const err = (status: number, code: string, body: object = {}) => new ApiError(status, code, 't', 'detail from server', body);
  const t = () => { TestBed.configureTestingModule({}); const i = TestBed.inject(I18n); i.add(OPS_ERR_MESSAGES); return i; };

  it('maps the documented operation codes to ar words; unknown codes fall back to the server detail', () => {
    const i = t();
    const cases: [number, string, string][] = [
      [400, 'Station.InvalidCapacity', 'ops.err.capacity'], [409, 'Inspection.OrderNotInQuality', 'ops.err.orderNotInQuality'],
      [400, 'Inspection.NoResults', 'ops.err.noResults'], [400, 'Inspection.UnknownItem', 'ops.err.unknownItem'], [400, 'Inspection.DuplicateItem', 'ops.err.duplicateItem'],
      [422, 'Job.Weekend', 'ops.err.weekend'], [409, 'Job.OrderNotReady', 'ops.err.orderNotReady'], [409, 'Job.AlreadyScheduled', 'ops.err.alreadyScheduled'],
      [409, 'Job.InvalidTransition', 'ops.err.invalidTransition'], [409, 'Job.NotEditable', 'ops.err.jobNotEditable'], [409, 'Job.NotDeletable', 'ops.err.jobNotDeletable'],
      [400, 'Job.KindMismatch', 'ops.err.kindMismatch'], [422, 'Job.TeamInactive', 'ops.err.teamInactive'], [400, 'Team.NoMembers', 'ops.err.noMembers'], [409, 'Team.KindLocked', 'ops.err.kindLocked'],
    ];
    for (const [s, code, key] of cases) expect(opsErrorText(err(s, code), i)).toBe(i.t(key));
    expect(opsErrorText(err(409, 'Team.InUse', { usage: [{ source: 'jobs', n: 2 }] }), i)).toContain('2');
    expect(opsErrorText(err(412, 'Http.412'), i)).toBe(i.t('ops.err.stale'));
    expect(opsErrorText(err(500, 'Something.New'), i)).toBe('detail from server');
  });

  it('every message key exists in both languages', () => {
    expect(Object.keys(OPS_ERR_MESSAGES['ar']).sort()).toEqual(Object.keys(OPS_ERR_MESSAGES['en']).sort());
  });
});

