import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { I18n } from '../../core/i18n/i18n.service';
import { AftersalesApi, PublicDoorApi } from './aftersales.api';
import { ASF_ERR_MESSAGES, asfErrorText, isAftersalesConflict } from './aftersales.errors';
import { ApiError } from './api-client';
import { nextRequest } from './testing';

const ticket = (over: object = {}) => ({
  id: 't1', no: 'SRV-2026-00001', status: 'open', source: 'public', orderId: 'o1', orderNo: 'ORD-2026-00042', customerId: 'c1', customerName: 'منى', doorUnitId: 'u1', doorCode: 'ORD-2026-00042-1-1',
  contactName: 'منى', contactPhone: '+965 9900 1122', description: 'الباب يحتك بالأرضية', visitDate: null, visitWindow: null, teamId: null, teamName: null, inWarranty: true, chargeAmount: null,
  resolutionNote: null, staffNote: null, doneAt: null, closedAt: null, createdAt: '2026-12-11T08:00:00Z', version: 7, ...over,
});

describe('AftersalesApi', () => {
  let ctrl: HttpTestingController;
  let api: AftersalesApi;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    ctrl = TestBed.inject(HttpTestingController);
    api = TestBed.inject(AftersalesApi);
  });

  it('lists the tickets with the filters and the server page', async () => {
    const p = api.tickets({ status: 'scheduled', teamId: 'tm', inWarranty: false, q: ' srv ' }, 2, 500);
    const req = await nextRequest(ctrl, (r) => r.url.endsWith('/service-tickets'));
    expect(req.request.params.get('status')).toBe('scheduled');
    expect(req.request.params.get('teamId')).toBe('tm');
    expect(req.request.params.get('inWarranty')).toBe('false');
    expect(req.request.params.get('q')).toBe('srv');
    expect(req.request.params.get('page')).toBe('2');
    expect(req.request.params.get('pageSize')).toBe('200');
    req.flush({ items: [], page: 2, pageSize: 200, total: 0 });
    expect(await p).toEqual({ items: [], total: 0 });
  });

  it('reads a ticket with its ETag as the version and sends it back as If-Match on a change', async () => {
    const read = api.ticket('t1');
    const get = await nextRequest(ctrl, (r) => r.method === 'GET' && r.url.endsWith('/service-tickets/t1'));
    get.flush(ticket(), { headers: { ETag: '"7"' } });
    const t = await read;
    expect(t.version).toBe('7');

    const done = api.setTicketStatus(t, 'done', ' تم الضبط ', 0);
    const post = await nextRequest(ctrl, (r) => r.method === 'POST' && r.url.endsWith('/service-tickets/t1/status'));
    expect(post.request.headers.get('If-Match')).toBe('"7"');
    expect(post.request.body).toEqual({ status: 'done', resolutionNote: 'تم الضبط', chargeAmount: 0 });
    post.flush(ticket({ status: 'done', version: 8 }), { headers: { ETag: '"8"' } });
    expect((await done).version).toBe('8');
  });

  it('schedules with the date, the half of the day and the team', async () => {
    const p = api.scheduleTicket({ id: 't1', version: '7' }, '2026-12-14', 'pm', 'tm');
    const req = await nextRequest(ctrl, (r) => r.url.endsWith('/service-tickets/t1/schedule'));
    expect(req.request.body).toEqual({ visitDate: '2026-12-14', visitWindow: 'pm', teamId: 'tm' });
    expect(req.request.headers.get('If-Match')).toBe('"7"');
    req.flush(ticket({ status: 'scheduled' }));
    expect((await p).status).toBe('scheduled');
  });

  it('opens a staff ticket with the order and the door, trimming the text', async () => {
    const p = api.createTicket({ orderId: 'o1', doorUnitId: 'u1', description: '  الباب لا يُغلق  ' });
    const req = await nextRequest(ctrl, (r) => r.method === 'POST' && r.url.endsWith('/service-tickets'));
    expect(req.request.body).toEqual({ orderId: 'o1', doorUnitId: 'u1', contactName: null, contactPhone: null, description: 'الباب لا يُغلق' });
    req.flush(ticket(), { status: 201, statusText: 'Created' });
    expect((await p).no).toBe('SRV-2026-00001');
  });

  it('corrects a door and rotates its token with If-Match', async () => {
    const door = { id: 'u1', version: '3' };
    const fix = api.correctDoor(door, { installedOn: '2026-01-10', warrantyMonths: 18, nextMaintenanceOn: null });
    const put = await nextRequest(ctrl, (r) => r.method === 'PUT' && r.url.endsWith('/door-units/u1'));
    expect(put.request.headers.get('If-Match')).toBe('"3"');
    expect(put.request.body).toEqual({ installedOn: '2026-01-10', warrantyMonths: 18, nextMaintenanceOn: null });
    put.flush({ id: 'u1', version: 4 }, { headers: { ETag: '"4"' } });
    expect((await fix).version).toBe('4');

    const rotate = api.rotateToken({ id: 'u1', version: '4' });
    const post = await nextRequest(ctrl, (r) => r.url.endsWith('/door-units/u1/rotate-token'));
    expect(post.request.headers.get('If-Match')).toBe('"4"');
    post.flush({ publicUrl: 'https://rawaqkw.com/d/abc', version: 5 }, { headers: { ETag: '"5"' } });
    expect(await rotate).toEqual({ publicUrl: 'https://rawaqkw.com/d/abc', version: '5' });
  });

  it('takes a door out of service with a trimmed reason and puts it back, both with If-Match, and filters the list by active', async () => {
    const off = api.deactivateDoor({ id: 'u1', version: '5' }, '  استُبدل الباب  ');
    const post = await nextRequest(ctrl, (r) => r.method === 'POST' && r.url.endsWith('/door-units/u1/deactivate'));
    expect(post.request.headers.get('If-Match')).toBe('"5"');
    expect(post.request.body).toEqual({ reason: 'استُبدل الباب' });
    post.flush({ id: 'u1', active: false, inactiveReason: 'استُبدل الباب', version: 6 }, { headers: { ETag: '"6"' } });
    const d = await off;
    expect(d.active).toBe(false);
    expect(d.version).toBe('6');

    const on = api.reactivateDoor(d);
    const back = await nextRequest(ctrl, (r) => r.method === 'POST' && r.url.endsWith('/door-units/u1/reactivate'));
    expect(back.request.headers.get('If-Match')).toBe('"6"');
    back.flush({ id: 'u1', active: true, inactiveReason: null, version: 7 }, { headers: { ETag: '"7"' } });
    expect((await on).active).toBe(true);

    const list = api.doors({ active: false }, 1, 10);
    const get = await nextRequest(ctrl, (r) => r.url.endsWith('/door-units'));
    expect(get.request.params.get('active')).toBe('false');
    get.flush({ items: [], page: 1, pageSize: 10, total: 0 });
    await list;
    const all = api.doors({ active: null }, 1, 10);
    const get2 = await nextRequest(ctrl, (r) => r.url.endsWith('/door-units'));
    expect(get2.request.params.has('active')).toBe(false);
    get2.flush({ items: [], page: 1, pageSize: 10, total: 0 });
    await all;
  });

  it('turns the error codes into Arabic texts and tells a conflict from a failure', () => {
    const i18n = TestBed.inject(I18n);
    i18n.add(ASF_ERR_MESSAGES);
    const e = (status: number, code: string) => new ApiError(status, code, '', '');
    expect(asfErrorText(e(409, 'ServiceTicket.ChargeInWarranty'), i18n)).toBe('لا يُسجَّل مبلغ على زيارة ضمن الضمان');
    expect(asfErrorText(e(412, 'Concurrency.Stale'), i18n)).toContain('تم تعديل');
    expect(asfErrorText(e(409, 'DoorUnit.HasLiveTicket'), i18n)).toContain('طلب صيانة قائم');
    expect(isAftersalesConflict(e(412, 'x'))).toBe(true);
    expect(isAftersalesConflict(e(400, 'x'))).toBe(false);
  });
});

describe('PublicDoorApi', () => {
  let ctrl: HttpTestingController;
  let api: PublicDoorApi;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    ctrl = TestBed.inject(HttpTestingController);
    api = TestBed.inject(PublicDoorApi);
  });

  it('reads the door by its token and posts a request with the empty bot trap', async () => {
    const read = api.door('a'.repeat(32));
    (await nextRequest(ctrl, (r) => r.method === 'GET' && r.url.endsWith('/public/doors/' + 'a'.repeat(32)))).flush({ code: 'ORD-1-1-1' });
    expect((await read).code).toBe('ORD-1-1-1');

    const send = api.request('abc', { name: 'منى', phone: '99001122', description: 'الباب يحتك بالأرضية' });
    const req = await nextRequest(ctrl, (r) => r.method === 'POST' && r.url.endsWith('/public/doors/abc/service-requests'));
    expect(req.request.body).toEqual({ name: 'منى', phone: '99001122', description: 'الباب يحتك بالأرضية', website: '' });
    req.flush({ ticketNo: 'SRV-2026-00001', existing: false }, { status: 201, statusText: 'Created' });
    expect(await send).toEqual({ ticketNo: 'SRV-2026-00001', existing: false });
    ctrl.verify();
  });
});
