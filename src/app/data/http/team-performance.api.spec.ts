import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { MasterDataApi } from './masterdata.api';
import { settingsFromDto } from './masterdata.mapper';
import { TeamPerformanceApi } from './team-performance.api';
import { nextRequest } from './testing';

const total = { jobsDone: 4, onTime: 3, onTimePct: 75, planned: 4, rescheduled: 1, failed: 0, failEvents: 0, perWorkDay: 0.8, tickets: null, rating: null, commission: null };
const row = {
  teamId: 't1', name: 'فريق التوصيل', nameEn: null, kind: 'delivery', active: true, members: ['خالد'], jobsDone: 4, onTime: 3, onTimePct: '75.0', planned: 4, rescheduled: 1, failed: 0, failEvents: 0,
  perWorkDay: 0.8, tickets: null, rating: { avg: '4.5', count: 2 }, commission: null,
};
const dto = { sizes: { minW: 60, maxW: 120, minH: 180, maxH: 260 }, presets: [], contact: { phone: '1', whatsapp: '1', email: 'a@b.c' }, production: { workingDays: [0], hoursPerDay: 8 } };

describe('TeamPerformanceApi', () => {
  let ctrl: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    ctrl = TestBed.inject(HttpTestingController);
  });

  it('reads the report of a period and kind and normalises the optional parts', async () => {
    const p = TestBed.inject(TeamPerformanceApi).report({ from: '2026-12-01', to: '2026-12-12', kind: 'delivery' });
    const req = await nextRequest(ctrl, (r) => r.url === '/api/v1/insights/teams');
    expect(req.request.params.get('from')).toBe('2026-12-01');
    expect(req.request.params.get('to')).toBe('2026-12-12');
    expect(req.request.params.get('kind')).toBe('delivery');
    req.flush({ from: '2026-12-01', to: '2026-12-12', workDays: 5, commissionVisible: false, teams: [row], totals: { all: total, delivery: total, installation: { ...total, jobsDone: 0, onTimePct: null } } });
    const r = await p;
    expect(r.teams[0].onTimePct).toBe(75);
    expect(r.teams[0].rating).toEqual({ avg: 4.5, count: 2 });
    expect(r.teams[0].commission).toBeNull();
    expect(r.totals.installation.onTimePct).toBeNull();
    ctrl.verify();
  });

  it('an empty kind is not sent', async () => {
    const p = TestBed.inject(TeamPerformanceApi).report({ from: '2026-12-01', to: '2026-12-12', kind: '' });
    const req = await nextRequest(ctrl, (r) => r.url === '/api/v1/insights/teams');
    expect(req.request.params.has('kind')).toBe(false);
    req.flush({ from: '2026-12-01', to: '2026-12-12', workDays: 0, commissionVisible: true, teams: [], totals: { all: total, delivery: total, installation: total } });
    await p;
    ctrl.verify();
  });

  it('reads the jobs of one team with the page', async () => {
    const p = TestBed.inject(TeamPerformanceApi).teamJobs('t1', { from: '2026-12-01', to: '2026-12-12', page: 2, pageSize: 10 });
    const req = await nextRequest(ctrl, (r) => r.url === '/api/v1/insights/teams/t1/jobs');
    expect(req.request.params.get('page')).toBe('2');
    expect(req.request.params.get('pageSize')).toBe('10');
    req.flush({ items: [{ jobId: 'j1', orderNo: 'ORD-1', onTime: false }], page: 2, pageSize: 10, total: 11 });
    const r = await p;
    expect(r.total).toBe(11);
    expect(r.items[0].jobId).toBe('j1');
    ctrl.verify();
  });
});

describe('commission settings', () => {
  it('the settings document carries the commission only when the API sent it', () => {
    expect(settingsFromDto(dto).commission).toBeUndefined();
    expect(settingsFromDto({ ...dto, commission: null }).commission).toBeUndefined();
    expect(settingsFromDto({ ...dto, commission: { deliveryPerJob: '2', installationPerJob: 5 } }).commission).toEqual({ deliveryPerJob: 2, installationPerJob: 5 });
  });

  it('PUT /settings/commission carries the version in If-Match and keeps the rates over a section that does not return them', async () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const ctrl = TestBed.inject(HttpTestingController);
    const cur = settingsFromDto({ ...dto, version: '7', commission: { deliveryPerJob: 2, installationPerJob: 5 } });
    const api = TestBed.inject(MasterDataApi);

    const p = api.saveCommission(cur, { deliveryPerJob: 3, installationPerJob: 6 });
    const req = await nextRequest(ctrl, (r) => r.method === 'PUT' && r.url === '/api/v1/settings/commission');
    expect(req.request.headers.get('If-Match')).toBe('"7"');
    expect(req.request.body).toEqual({ deliveryPerJob: 3, installationPerJob: 6 });
    req.flush({ ...dto, version: 8, commission: { deliveryPerJob: 3, installationPerJob: 6 } });
    expect((await p).commission).toEqual({ deliveryPerJob: 3, installationPerJob: 6 });

    // another section answers the document without the rates: the ones we hold stay
    const q = api.saveMargin(cur, { minMarginPercent: 30, lookbackDays: 45, costFromReceipt: false });
    const margin = await nextRequest(ctrl, (r) => r.method === 'PUT' && r.url === '/api/v1/settings/margin');
    margin.flush({ ...dto, version: 9, commission: null });
    expect((await q).commission).toEqual({ deliveryPerJob: 2, installationPerJob: 5 });
    ctrl.verify();
  });
});
