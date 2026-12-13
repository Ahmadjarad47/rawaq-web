import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { ApiError } from './api-client';
import { MessagingApi } from './messaging.api';
import { nextRequest } from './testing';

const detail = { id: 'm1', templateCode: 'general', customerId: 'c1', toName: 'Sara', toPhone: '+96555500000', toEmail: null, channel: 'manual', status: 'queued', lang: 'ar', body: 'مرحبا', emailSubject: null, waLink: 'https://wa.me/96555500000?text=x', subjectType: null, subjectId: null, attempts: 0, lastError: null, queuedAt: '2026-12-01T10:00:00Z', queuedByName: 'Ali', sentAt: null, sentByName: null, version: 3 };

describe('MessagingApi', () => {
  let ctrl: HttpTestingController;
  let api: MessagingApi;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    ctrl = TestBed.inject(HttpTestingController);
    api = TestBed.inject(MessagingApi);
  });

  it('notifications: list with paging params, unread count, mark read and mark all', async () => {
    const list = api.notifications({ unread: true, pageSize: 10 });
    const r = await nextRequest(ctrl, (x) => x.url === '/api/v1/notifications');
    expect(r.request.params.get('unread')).toBe('true');
    expect(r.request.params.get('pageSize')).toBe('10');
    r.flush({ items: [{ id: 'n1' }], page: 1, pageSize: 10, total: 1 });
    expect((await list).items[0].id).toBe('n1');

    const c = api.unreadCount();
    (await nextRequest(ctrl, (x) => x.url === '/api/v1/notifications/unread-count')).flush({ count: 7 });
    expect(await c).toBe(7);

    const rd = api.markRead('n1');
    const rr = await nextRequest(ctrl, (x) => x.url === '/api/v1/notifications/n1/read');
    expect(rr.request.method).toBe('POST');
    rr.flush(null, { status: 204, statusText: 'No Content' });
    await rd;

    const all = api.markAllRead();
    const ra = await nextRequest(ctrl, (x) => x.url === '/api/v1/notifications/read-all');
    expect(ra.request.body).toEqual({});
    ra.flush(null, { status: 204, statusText: 'No Content' });
    await all;
    ctrl.verify();
  });

  it('messages: only the set filters go on the query; versions become strings', async () => {
    const p = api.messages({ status: 'queued', channel: '', templateCode: '', from: '2026-12-01', to: '', q: ' sara ' }, 2, 25);
    const r = await nextRequest(ctrl, (x) => x.url === '/api/v1/messages');
    expect(r.request.params.get('status')).toBe('queued');
    expect(r.request.params.has('channel')).toBe(false);
    expect(r.request.params.get('q')).toBe('sara');
    expect(r.request.params.get('from')).toBe('2026-12-01');
    expect(r.request.params.get('page')).toBe('2');
    r.flush({ items: [{ id: 'm1', version: 4 }], page: 2, pageSize: 25, total: 26 });
    const out = await p;
    expect(out.total).toBe(26);
    expect(out.items[0].version).toBe('4');
    ctrl.verify();
  });

  it('transitions send If-Match with the row version and answer the detail', async () => {
    const p = api.markSent('m1', '3');
    const r = await nextRequest(ctrl, (x) => x.url === '/api/v1/messages/m1/sent');
    expect(r.request.method).toBe('POST');
    expect(r.request.headers.get('If-Match')).toBe('"3"');
    r.flush({ ...detail, status: 'sent', version: 4 });
    const d = await p;
    expect(d.status).toBe('sent');
    expect(d.version).toBe('4');

    const c = api.cancel('m1', '4');
    const rc = await nextRequest(ctrl, (x) => x.url === '/api/v1/messages/m1/cancel');
    expect(rc.request.headers.get('If-Match')).toBe('"4"');
    rc.flush({ ...detail, status: 'cancelled', version: 5 });
    expect((await c).status).toBe('cancelled');
    const t = api.retry('m1', '5');
    const rr = await nextRequest(ctrl, (x) => x.url === '/api/v1/messages/m1/retry');
    rr.flush({ ...detail, status: 'queued', version: 6 });
    expect((await t).version).toBe('6');
  });

  it('a 409 on a transition surfaces its problem code', async () => {
    const p = api.markSent('m1', '3');
    (await nextRequest(ctrl, (x) => x.url === '/api/v1/messages/m1/sent')).flush({ title: 't', detail: 'd', code: 'Message.InvalidTransition' }, { status: 409, statusText: 'Conflict' });
    await expect(p).rejects.toMatchObject({ status: 409, code: 'Message.InvalidTransition' });
  });

  it('send posts the request and the detail read gives the text and the version', async () => {
    const s = api.send({ templateCode: 'general', customerId: 'c1', vars: { text: 'hi' } });
    const r = await nextRequest(ctrl, (x) => x.url === '/api/v1/messages' && x.method === 'POST');
    expect(r.request.body).toEqual({ templateCode: 'general', customerId: 'c1', vars: { text: 'hi' } });
    r.flush({ id: 'm1', channel: 'manual', status: 'queued', waLink: 'https://wa.me/1' }, { status: 201, statusText: 'Created' });
    expect((await s).id).toBe('m1');
    const d = api.message('m1');
    (await nextRequest(ctrl, (x) => x.url === '/api/v1/messages/m1')).flush(detail, { headers: { ETag: '"3"' } });
    expect((await d).body).toBe('مرحبا');
  });

  it('saveTemplate: PUT with If-Match; the 400 keeps failedRules', async () => {
    const ok = api.saveTemplate('general', { bodyAr: 'a', bodyEn: 'b', active: true }, '2');
    const r = await nextRequest(ctrl, (x) => x.url === '/api/v1/message-templates/general');
    expect(r.request.method).toBe('PUT');
    expect(r.request.headers.get('If-Match')).toBe('"2"');
    r.flush({ code: 'general', ownerPart: 18, name: { ar: 'ع', en: 'e' }, bodyAr: 'a', bodyEn: 'b', variables: ['text'], active: true, version: 3 });
    expect((await ok).version).toBe('3');

    const bad = api.saveTemplate('general', { bodyAr: 'a {foo}', bodyEn: 'b', active: true }, '3');
    (await nextRequest(ctrl, (x) => x.url === '/api/v1/message-templates/general')).flush(
      { title: 'x', detail: 'y', code: 'MessageTemplate.Invalid', failedRules: ['unknownVariable:foo'] }, { status: 400, statusText: 'Bad Request' });
    const e = await bad.catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ApiError);
    expect((e as ApiError).body).toMatchObject({ failedRules: ['unknownVariable:foo'] });
  });

  it('daily tasks, run, digest and preview hit their endpoints', async () => {
    const t = api.dailyTasks();
    (await nextRequest(ctrl, (x) => x.url === '/api/v1/daily-tasks')).flush({ hour: 7, nextRunAt: null, tasks: [] });
    expect((await t).hour).toBe(7);
    const run = api.runTask('digest');
    const rr = await nextRequest(ctrl, (x) => x.url === '/api/v1/daily-tasks/digest/run');
    expect(rr.request.method).toBe('POST');
    rr.flush({ status: 'done', summary: 'ok' });
    expect((await run).summary).toBe('ok');
    const dg = api.digest('2026-12-01');
    const rd = await nextRequest(ctrl, (x) => x.url === '/api/v1/insights/digest');
    expect(rd.request.params.get('day')).toBe('2026-12-01');
    rd.flush({ day: '2026-12-01', severity: 'info', blocks: [] });
    expect((await dg).blocks).toEqual([]);
    const pv = api.previewTemplate('general', 'ar');
    const rp = await nextRequest(ctrl, (x) => x.url === '/api/v1/message-templates/general/preview');
    expect(rp.request.body).toEqual({ lang: 'ar' });
    rp.flush({ body: 'x', length: 1 });
    expect((await pv).length).toBe(1);
    ctrl.verify();
  });
});
