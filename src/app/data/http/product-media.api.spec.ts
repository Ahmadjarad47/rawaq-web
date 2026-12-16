import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { I18n } from '../../core/i18n/i18n.service';
import { ApiError } from './api-client';
import { ProductMediaApi } from './product-media.api';
import { MEDIA_ERR_MESSAGES, mediaErrorText } from './product-media.errors';
import { nextRequest } from './testing';

/** a MediaResponse as the API sends it (version is a number) */
const res = (over: object = {}) => ({
  id: 'm1', kind: 'photo', color: 'walnut', isCover: true, sortOrder: 0, altAr: 'باب جوزي', altEn: 'Walnut door', tintMaterial: null, originalName: 'باب.jpg', size: 345678,
  width: 1200, height: 1600, triangles: null, textureCount: null, colorOnProduct: true, createdAt: '2026-12-15T08:00:00Z', uploadedByName: 'أحمد', version: 7, ...over,
});

describe('ProductMediaApi', () => {
  let ctrl: HttpTestingController;
  let api: ProductMediaApi;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    ctrl = TestBed.inject(HttpTestingController);
    api = TestBed.inject(ProductMediaApi);
  });

  it('lists the media of a product: the version as text, the product id on every item', async () => {
    const p = api.list('p1');
    const req = await nextRequest(ctrl, (r) => r.method === 'GET' && r.url.endsWith('/products/p1/media'));
    req.flush({ items: [res(), res({ id: 'm2', kind: 'model', color: null, isCover: false, sortOrder: 1, width: null, height: null, triangles: 1200, textureCount: 2, tintMaterial: 'Door', version: 3 })] });
    const items = await p;
    expect(items.map((i) => [i.id, i.kind, i.version, i.productId])).toEqual([['m1', 'photo', '7', 'p1'], ['m2', 'model', '3', 'p1']]);
    expect(items[1]).toMatchObject({ tintMaterial: 'Door', triangles: 1200, textureCount: 2 });
  });

  it('uploads a photo as multipart to /products/p1/media with the fields, reports the progress and takes the version from the ETag', async () => {
    const progress: number[] = [];
    const p = api.upload('p1', new Blob(['jpeg']), 'باب.jpg', { kind: 'photo', color: 'walnut', altAr: ' باب جوزي ', altEn: 'Walnut door', isCover: true }, (n) => progress.push(n));
    const req = await nextRequest(ctrl, (r) => r.method === 'POST');
    expect(req.request.url).toMatch(/\/api\/v1\/products\/p1\/media$/);
    const form = req.request.body as FormData;
    expect(form.get('kind')).toBe('photo');
    expect(form.get('color')).toBe('walnut');
    expect(form.get('altAr')).toBe('باب جوزي');
    expect(form.get('altEn')).toBe('Walnut door');
    expect(form.get('isCover')).toBe('true');
    expect(form.has('tintMaterial')).toBe(false);
    expect((form.get('file') as File).name).toBe('باب.jpg');
    req.flush(res(), { status: 201, statusText: 'Created', headers: { ETag: '"9"' } });
    const saved = await p;
    expect(saved).toMatchObject({ id: 'm1', productId: 'p1', version: '9' });
    expect(progress.at(-1)).toBe(100);
  });

  it('uploads a model with its tint material as it is (not trimmed) and leaves out the empty optional fields', async () => {
    const p = api.upload('p1', new Blob(['glTF']), 'door.glb', { kind: 'model', tintMaterial: 'Door Panel ', color: null, altAr: '  ' });
    const req = await nextRequest(ctrl, (r) => r.method === 'POST');
    const form = req.request.body as FormData;
    expect(form.get('kind')).toBe('model');
    expect(form.get('tintMaterial')).toBe('Door Panel ');
    expect(['color', 'altAr', 'altEn', 'isCover'].filter((k) => form.has(k))).toEqual([]);
    req.flush(res({ kind: 'model', color: null, isCover: false, tintMaterial: 'Door' }), { status: 201, statusText: 'Created', headers: { ETag: '"2"' } });
    expect((await p).version).toBe('2');
  });

  it('patches with If-Match, sends only the given fields (null clears) and keeps the product id', async () => {
    const p = api.patch({ id: 'm1', productId: 'p1', version: '7' }, { color: null, altEn: 'Door', isCover: true });
    const req = await nextRequest(ctrl, (r) => r.method === 'PATCH');
    expect(req.request.url).toMatch(/\/products\/p1\/media\/m1$/);
    expect(req.request.headers.get('If-Match')).toBe('"7"');
    expect(req.request.body).toEqual({ color: null, altEn: 'Door', isCover: true });
    expect(Object.keys(req.request.body as object)).toEqual(['color', 'altEn', 'isCover']);
    req.flush(res({ color: null, altEn: 'Door', version: 8 }), { headers: { ETag: '"8"' } });
    expect(await p).toMatchObject({ id: 'm1', productId: 'p1', color: null, version: '8' });
  });

  it('reorders with a PUT of { ids } and no If-Match, and answers the new list', async () => {
    const p = api.reorder('p1', ['m2', 'm1']);
    const req = await nextRequest(ctrl, (r) => r.method === 'PUT');
    expect(req.request.url).toMatch(/\/products\/p1\/media\/order$/);
    expect(req.request.body).toEqual({ ids: ['m2', 'm1'] });
    expect(req.request.headers.has('If-Match')).toBe(false);
    req.flush({ items: [res({ id: 'm2', sortOrder: 0, version: 4 }), res({ sortOrder: 1, isCover: false, version: 8 })] });
    expect((await p).map((i) => [i.id, i.sortOrder, i.version, i.productId])).toEqual([['m2', 0, '4', 'p1'], ['m1', 1, '8', 'p1']]);
  });

  it('deletes with If-Match', async () => {
    const d = api.remove({ id: 'm1', productId: 'p1', version: '7' });
    const req = await nextRequest(ctrl, (r) => r.method === 'DELETE');
    expect(req.request.url).toMatch(/\/products\/p1\/media\/m1$/);
    expect(req.request.headers.get('If-Match')).toBe('"7"');
    req.flush(null, { status: 204, statusText: 'No Content' });
    await d;
  });

  it('fetches the admin bytes of a variant once as a blob: URL, and fetches again after a failure', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:test/1');
    const a = api.objectUrl('p1', 'm1', '480.webp');
    const b = api.objectUrl('p1', 'm1', '480.webp');
    const req = await nextRequest(ctrl, (r) => r.url.endsWith('/products/p1/media/m1/480.webp'));
    expect(req.request.responseType).toBe('blob');
    req.flush(new Blob(['webp'], { type: 'image/webp' }));
    expect(await a).toBe('blob:test/1');
    expect(await b).toBe('blob:test/1');
    expect(ctrl.match(() => true)).toEqual([]);

    const glb = api.objectUrl('p1', 'm2', 'model.glb');
    const failed = await nextRequest(ctrl, (r) => r.url.endsWith('/products/p1/media/m2/model.glb'));
    failed.flush(new Blob([]), { status: 404, statusText: 'Not Found' });
    expect(await glb.catch((e: unknown) => e)).toBeInstanceOf(ApiError);
    const again = api.objectUrl('p1', 'm2', 'model.glb');
    (await nextRequest(ctrl, (r) => r.url.endsWith('/m2/model.glb'))).flush(new Blob(['glTF']));
    expect(await again).toBe('blob:test/1');
  });

  it('turns an upload problem into an ApiError', async () => {
    const p = api.upload('p1', new Blob(['x']), 'x.svg', { kind: 'photo' });
    const req = await nextRequest(ctrl, (r) => r.method === 'POST');
    req.flush({ code: 'Media.TypeNotAllowed', title: 't', detail: 'd', allowed: ['image/jpeg'] }, { status: 400, statusText: 'Bad Request' });
    const e = await p.catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ApiError);
    expect((e as ApiError).code).toBe('Media.TypeNotAllowed');
  });
});

describe('mediaErrorText', () => {
  let i18n: I18n;
  beforeEach(() => {
    TestBed.configureTestingModule({});
    i18n = TestBed.inject(I18n);
    i18n.add(MEDIA_ERR_MESSAGES);
    i18n.lang.set('ar');
  });
  const err = (status: number, code: string, extra: object = {}, detail = '') => new ApiError(status, code, '', detail, { code, ...extra });

  it('has an Arabic and an English text for every Media.* code', () => {
    const codes = ['TypeNotAllowed', 'TooLarge', 'Empty', 'Unreadable', 'TooSmall', 'Invalid', 'OrderMismatch', 'ModelInvalid', 'ColorNotOnProduct', 'LimitReached', 'CoverConflict', 'NotFound'];
    for (const lang of ['ar', 'en'] as const) {
      i18n.lang.set(lang);
      for (const c of codes) {
        const text = mediaErrorText(err(400, `Media.${c}`), i18n);
        expect(text, `${lang} Media.${c}`).not.toMatch(/^media\.err\.|\{\w+\}/);
        expect(text, `${lang} Media.${c}`).not.toBe(i18n.t('media.err.generic'));
      }
    }
  });

  it('fills the numbers the problem carries', () => {
    expect(mediaErrorText(err(400, 'Media.TooLarge', { maxBytes: 25 * 1024 * 1024 }), i18n)).toContain('25');
    expect(mediaErrorText(err(400, 'Media.TooSmall', { minSide: 800 }), i18n)).toContain('800');
    expect(mediaErrorText(err(409, 'Media.LimitReached', { limit: 12 }), i18n)).toContain('12');
  });

  it('says which check of the model failed, and falls back to the general model text for an unknown reason', () => {
    i18n.lang.set('en');
    expect(mediaErrorText(err(400, 'Media.ModelInvalid', { reason: 'external-uri' }), i18n)).toContain('inside the GLB');
    expect(mediaErrorText(err(400, 'Media.ModelInvalid', { reason: 'tint-material-missing' }), i18n)).toContain('material');
    expect(mediaErrorText(err(400, 'Media.ModelInvalid', { reason: 'something-new' }), i18n)).toBe(mediaErrorText(err(400, 'Media.ModelInvalid'), i18n));
  });

  it('maps the stale version, the rate limit, a 413 and the network; an unknown code shows the server detail', () => {
    expect(mediaErrorText(err(412, 'Concurrency.Stale'), i18n)).toBe(i18n.t('media.err.stale'));
    expect(mediaErrorText(err(428, 'Http.428'), i18n)).toBe(i18n.t('media.err.stale'));
    expect(mediaErrorText(err(429, 'Http.429'), i18n)).toBe(i18n.t('media.err.rate'));
    expect(mediaErrorText(err(413, 'Http.413'), i18n)).toBe(i18n.t('media.err.tooLargeAny'));
    expect(mediaErrorText(err(0, 'Network.Unreachable'), i18n)).toBe(i18n.t('media.err.network'));
    expect(mediaErrorText(err(500, 'Something.Else', {}, 'تفاصيل'), i18n)).toBe('تفاصيل');
    expect(mediaErrorText(err(500, 'Something.Else'), i18n)).toBe(i18n.t('media.err.generic'));
  });
});
