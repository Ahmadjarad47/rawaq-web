import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { blankDraft } from '../../domain/surveys/survey';
import { TechApi, agendaFromDto } from './tech.api';
import { nextRequest } from './testing';

const job = (over: object = {}) => ({
  id: 'j1', orderId: 'o1', orderNo: 'ORD-2026-00001', kind: 'installation', status: 'planned', date: '2026-12-14', window: 'am', address: 'الجابرية', mapUrl: 'https://maps', notes: null,
  orderNotes: null, completedAt: null, version: 5, team: { id: 't1', name: 'فريق أ', members: ['بدر'] }, customer: { name: 'خالد', phone: '99887766', whatsappUrl: 'https://wa.me/96599887766' },
  doors: [], doorCount: 2, photos: 0, signatureRequired: false, signature: null, allowedStatuses: ['on-the-way', 'done', 'failed'], fieldNotes: [], ...over,
});

describe('TechApi', () => {
  let ctrl: HttpTestingController;
  let api: TechApi;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    ctrl = TestBed.inject(HttpTestingController);
    api = TestBed.inject(TechApi);
  });

  it('reads a job with its ETag as the version', async () => {
    const p = api.job('j1');
    const req = await nextRequest(ctrl, (r) => r.url.endsWith('/tech/jobs/j1'));
    req.flush(job(), { headers: { ETag: '"6"' } });
    expect((await p).version).toBe('6');
  });

  it('moves a job with If-Match and the Idempotency-Key of the outbox entry', async () => {
    const p = api.jobStatus('j1', 'on-the-way', '5', 'key-1');
    const req = await nextRequest(ctrl, (r) => r.method === 'POST' && r.url.endsWith('/tech/jobs/j1/status'));
    expect(req.request.headers.get('If-Match')).toBe('"5"');
    expect(req.request.headers.get('Idempotency-Key')).toBe('key-1');
    expect(req.request.body).toEqual({ status: 'on-the-way' });
    req.flush(job({ status: 'on-the-way', version: 6 }));
    expect((await p).status).toBe('on-the-way');
  });

  it('sends a trimmed note and a visit done with its resolution and key', async () => {
    const n = api.jobNote('j1', '  وصلنا  ', 'k2');
    const r1 = await nextRequest(ctrl, (r) => r.url.endsWith('/tech/jobs/j1/notes'));
    expect(r1.request.body).toEqual({ text: 'وصلنا' });
    expect(r1.request.headers.get('Idempotency-Key')).toBe('k2');
    r1.flush({ id: 'n1', text: 'وصلنا', authorName: 'بدر', createdAt: '2026-12-14T08:00:00Z', mine: true }, { status: 201, statusText: 'Created' });
    expect((await n).id).toBe('n1');

    const v = api.visitDone('v1', ' تم تبديل المفصلة ', null, '3', 'k3');
    const r2 = await nextRequest(ctrl, (r) => r.url.endsWith('/tech/visits/v1/done'));
    expect(r2.request.headers.get('If-Match')).toBe('"3"');
    expect(r2.request.body).toEqual({ resolutionNote: 'تم تبديل المفصلة', chargeAmount: null });
    r2.flush({ id: 'v1', no: 'SRV-1', status: 'done', version: 4, fieldNotes: [] });
    expect((await v).version).toBe('4');
  });

  it('creates a survey with the draft client id and submits with If-Match', async () => {
    const draft = { ...blankDraft('2026-12-14'), address: 'السالمية' };
    const c = api.createSurvey(draft);
    const r1 = await nextRequest(ctrl, (r) => r.method === 'POST' && r.url.endsWith('/tech/surveys'));
    expect((r1.request.body as { clientId: string }).clientId).toBe(draft.clientId);
    r1.flush({ id: 's1', no: 'SRV-2026-00001', contactName: 'x', phone: '99887766', address: 'السالمية', visitDate: '2026-12-14', status: 'draft', openingsCount: 0, doorCount: 0, quotes: [], openings: [], version: 2 }, { headers: { ETag: '"2"' } });
    expect((await c).id).toBe('s1');

    const s = api.submitSurvey('s1', '2', 'k4');
    const r2 = await nextRequest(ctrl, (r) => r.url.endsWith('/tech/surveys/s1/submit'));
    expect(r2.request.headers.get('If-Match')).toBe('"2"');
    expect(r2.request.headers.get('Idempotency-Key')).toBe('k4');
    r2.flush({ id: 's1', no: 'SRV-2026-00001', contactName: 'x', phone: '1', address: 'a', visitDate: '2026-12-14', status: 'submitted', openingsCount: 1, doorCount: 1, quotes: [], openings: [], version: 3 });
    expect((await s).status).toBe('submitted');
  });

  it('maps the agenda sections with text versions', () => {
    const item = { type: 'job', id: 'j1', kind: 'delivery', status: 'planned', date: '2026-12-14', window: 'am', teamId: 't', teamName: 'ف', orderId: 'o', orderNo: 'ORD-1', customerName: 'c', address: 'a', version: 9 };
    const a = agendaFromDto({ date: '2026-12-14', from: '2026-12-07', to: '2026-12-28', today: [item as never], upcoming: [], recent: [] });
    expect(a.today[0].version).toBe('9');
  });
});
