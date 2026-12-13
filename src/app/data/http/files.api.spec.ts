import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { I18n } from '../../core/i18n/i18n.service';
import { ApiError } from './api-client';
import { FilesApi, PublicFilesApi } from './files.api';
import { FILES_ERR_MESSAGES, filesErrorText } from './files.errors';
import { nextRequest } from './testing';

const att = (over: object = {}) => ({
  id: 'a1', ownerType: 'order', ownerId: 'o1', kind: 'photo', source: 'staff', originalName: 'باب.jpg', contentType: 'image/jpeg', size: 1234, width: 800, height: 600, caption: null,
  hasThumbnail: true, signer: null, createdAt: '2026-12-13T08:00:00Z', uploadedBy: 'u1', uploadedByName: 'أحمد', version: 7, ...over,
});

describe('FilesApi', () => {
  let ctrl: HttpTestingController;
  let api: FilesApi;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    ctrl = TestBed.inject(HttpTestingController);
    api = TestBed.inject(FilesApi);
  });

  it('lists the attachments of an owner with the owner and kind in the query, the version as text', async () => {
    const p = api.list({ type: 'service-ticket', id: 't1' }, 'photo');
    const req = await nextRequest(ctrl, (r) => r.url.endsWith('/files'));
    expect(req.request.params.get('ownerType')).toBe('service-ticket');
    expect(req.request.params.get('ownerId')).toBe('t1');
    expect(req.request.params.get('kind')).toBe('photo');
    req.flush({ items: [att()] });
    const list = await p;
    expect(list[0].version).toBe('7');
    expect(list[0].originalName).toBe('باب.jpg');
  });

  it('uploads a multipart form with the owner, the kind and the file, and reports the progress', async () => {
    const progress: number[] = [];
    const p = api.upload({ type: 'order', id: 'o1' }, 'document', new Blob(['%PDF-1.4']), 'عقد.pdf', (n) => progress.push(n), ' العقد ');
    const req = await nextRequest(ctrl, (r) => r.method === 'POST' && r.url.endsWith('/files'));
    const form = req.request.body as FormData;
    expect(form.get('ownerType')).toBe('order');
    expect(form.get('ownerId')).toBe('o1');
    expect(form.get('kind')).toBe('document');
    expect(form.get('caption')).toBe('العقد');
    expect((form.get('file') as File).name).toBe('عقد.pdf');
    req.flush(att({ kind: 'document', contentType: 'application/pdf', hasThumbnail: false }), { headers: { ETag: '"9"' }, status: 201, statusText: 'Created' });
    const saved = await p;
    expect(saved.version).toBe('9');
    expect(progress.at(-1)).toBe(100);
  });

  it('signs with the PNG data URL and deletes with If-Match', async () => {
    const p = api.sign({ type: 'job', id: 'j1' }, ' منى ', 'customer', 'data:image/png;base64,AAAA');
    const req = await nextRequest(ctrl, (r) => r.url.endsWith('/files/signatures'));
    expect(req.request.body).toEqual({ ownerType: 'job', ownerId: 'j1', signerName: 'منى', signerRole: 'customer', image: 'data:image/png;base64,AAAA' });
    req.flush(att({ kind: 'signature', signer: { name: 'منى', role: 'customer', signedAt: '2026-12-13T08:00:00Z' } }));
    expect((await p).signer?.role).toBe('customer');

    const d = api.remove({ id: 'a1', version: '7' });
    const del = await nextRequest(ctrl, (r) => r.method === 'DELETE');
    expect(del.request.url).toMatch(/\/files\/a1$/);
    expect(del.request.headers.get('If-Match')).toBe('"7"');
    del.flush(null, { status: 204, statusText: 'No Content' });
    await d;
  });

  it('turns a problem into an ApiError and a text', async () => {
    const p = api.upload({ type: 'order', id: 'o1' }, 'photo', new Blob(['x']), 'x.jpg');
    const req = await nextRequest(ctrl, (r) => r.method === 'POST');
    req.flush({ code: 'Attachment.TypeNotAllowed', title: 't', detail: 'd' }, { status: 400, statusText: 'Bad Request' });
    const e = await p.catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ApiError);
    const i18n = TestBed.inject(I18n);
    i18n.add(FILES_ERR_MESSAGES);
    expect(filesErrorText(e, i18n)).toContain('JPEG');
    expect(filesErrorText(new ApiError(409, 'Job.SignatureRequired', '', ''), i18n)).toContain('توقيع');
  });
});

describe('PublicFilesApi', () => {
  it('sends a door photo with the empty bot trap and answers the count and the limit', async () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const ctrl = TestBed.inject(HttpTestingController);
    const api = TestBed.inject(PublicFilesApi);
    const p = api.doorPhoto('a'.repeat(32), new Blob(['x']), 'p.jpg');
    const req = await nextRequest(ctrl, (r) => r.method === 'POST');
    expect(req.request.url).toMatch(/\/public\/doors\/a{32}\/photos$/);
    expect((req.request.body as FormData).get('website')).toBe('');
    req.flush({ count: 2, limit: 5 }, { status: 201, statusText: 'Created' });
    expect(await p).toEqual({ count: 2, limit: 5 });
  });
});
