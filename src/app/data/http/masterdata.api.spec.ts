import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TransferState, makeStateKey } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppSettings, LookupItem } from '../../domain/lookups/lookup';
import { ApiError } from './api-client';
import { MasterDataApi } from './masterdata.api';
import { BundleDto } from './masterdata.mapper';
import { nextRequest } from './testing';

const bundle: BundleDto = {
  lookups: { 'door-color': [{ code: 'white', ar: 'أبيض', en: 'White', active: true, order: 1, hex: '#f5f3ef' }] },
  settings: { sizes: { minW: 60, maxW: 120, minH: 180, maxH: 260 }, presets: [], contact: { phone: '1', whatsapp: '2', email: 'a@b.co' }, production: { workingDays: [0], hoursPerDay: 8 } },
  projects: [],
};
const item = (over: Partial<LookupItem> = {}): LookupItem => ({ id: 'u1', kind: 'doorColor', code: 'oak', ar: 'بلوط', en: 'Oak', active: true, order: 2, hex: '#b88a55', version: '5', ...over });
const lookupDto = { id: 'u1', kind: 'door-color', code: 'oak', nameAr: 'بلوط', nameEn: 'Oak', active: true, order: 2, hex: '#b88a55', version: 6 };

describe('MasterDataApi', () => {
  let api: MasterDataApi;
  let ctrl: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(MasterDataApi);
    ctrl = TestBed.inject(HttpTestingController);
  });

  it('fetches the public bundle once and shares it between callers', async () => {
    const a = api.bundle();
    const b = api.bundle();
    const req = await nextRequest(ctrl, (r) => r.method === 'GET' && r.urlWithParams === '/api/v1/public/master-data');
    req.flush(bundle);
    const [x, y] = await Promise.all([a, b]);
    expect(x).toBe(y);
    expect(x.lookups[0]).toMatchObject({ id: 'doorColor:white', hex: '#f5f3ef' });
    expect(api.fellBack).toBe(false);
    ctrl.verify();
  });

  it('falls back to the built-in defaults when the API is unreachable (the app still boots)', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const p = api.bundle();
    (await nextRequest(ctrl, (r) => r.url.endsWith('/public/master-data'))).error(new ProgressEvent('error'));
    const m = await p;
    expect(api.fellBack).toBe(true);
    expect(m.lookups.length).toBeGreaterThan(40);
    expect(m.settings.id).toBe('main');
    warn.mockRestore();
  });

  describe('a page prerendered at the last deploy', () => {
    const old: BundleDto = { ...bundle, settings: { ...bundle.settings, contact: { phone: 'old', whatsapp: '0', email: 'old@b.co' } } };
    beforeEach(() => TestBed.inject(TransferState).set(makeStateKey<BundleDto>('rawaq-master-data'), old));

    it('asks the API anyway (past the browser cache), so a change saved in the admin shows without a deploy', async () => {
      const p = api.bundle();
      const req = await nextRequest(ctrl, (r) => r.url.endsWith('/public/master-data'));
      expect(req.request.cache).toBe('no-cache');
      req.flush(bundle);
      expect((await p).settings.contact.phone).toBe('1');
    });

    it('keeps the deployed content, not the demo defaults, when the API is unreachable', async () => {
      const p = api.bundle();
      (await nextRequest(ctrl, (r) => r.url.endsWith('/public/master-data'))).error(new ProgressEvent('error'));
      expect((await p).settings.contact.phone).toBe('old');
      expect(api.fellBack).toBe(false);
    });
  });

  it('lists admin lookups with the kebab kind filter and maps the uuid + version', async () => {
    const p = api.lookups('doorColor');
    const req = await nextRequest(ctrl, (r) => r.urlWithParams === '/api/v1/lookups?kind=door-color');
    req.flush([lookupDto]);
    expect((await p)[0]).toMatchObject({ id: 'u1', kind: 'doorColor', version: '6' });
  });

  it('creates without If-Match and updates with If-Match = the item version', async () => {
    const c = api.createLookup(item({ id: '', code: '', version: undefined }));
    const r1 = await nextRequest(ctrl, (r) => r.method === 'POST' && r.urlWithParams === '/api/v1/lookups');
    expect(r1.request.headers.has('If-Match')).toBe(false);
    expect('code' in (r1.request.body as object)).toBe(false);
    r1.flush(lookupDto, { status: 201, statusText: 'Created' });
    expect((await c).id).toBe('u1');

    const u = api.updateLookup(item());
    const r2 = await nextRequest(ctrl, (r) => r.method === 'PUT' && r.urlWithParams === '/api/v1/lookups/u1');
    expect(r2.request.headers.get('If-Match')).toBe('"5"');
    expect(r2.request.body).toMatchObject({ kind: 'door-color', code: 'oak', nameAr: 'بلوط', hex: '#b88a55' });
    r2.flush({ ...lookupDto, version: 7 });
    expect((await u).version).toBe('7');
  });

  it('delete keeps the 409 usage list in the ApiError body', async () => {
    const p = api.deleteLookup(item());
    const req = await nextRequest(ctrl, (r) => r.method === 'DELETE' && r.urlWithParams === '/api/v1/lookups/u1');
    expect(req.request.headers.get('If-Match')).toBe('"5"');
    req.flush({ code: 'Lookup.InUse', title: 'مستعمل', detail: 'x', usage: [{ source: 'products', n: 3 }] }, { status: 409, statusText: 'Conflict' });
    const e = (await p.catch((x: unknown) => x)) as ApiError;
    expect(e.status).toBe(409);
    expect(e.code).toBe('Lookup.InUse');
    expect((e.body as { usage: { n: number }[] }).usage[0].n).toBe(3);
  });

  it('reorders with the kebab kind and the ids in order; reads usage by kind', async () => {
    const r = api.reorderLookups('doorColor', ['a', 'b']);
    const req = await nextRequest(ctrl, (x) => x.method === 'PUT' && x.urlWithParams === '/api/v1/lookups/reorder');
    expect(req.request.body).toEqual({ kind: 'door-color', ids: ['a', 'b'] });
    req.flush(null, { status: 204, statusText: 'No Content' });
    await r;

    const u = api.usage('defectCategory');
    (await nextRequest(ctrl, (x) => x.urlWithParams === '/api/v1/lookups/usage?kind=defect-category')).flush({ surface: [{ source: 'check-items', n: 3 }], finish: [] });
    expect((await u)['surface'][0]).toEqual({ source: 'check-items', n: 3 });
  });

  const settings: AppSettings = { id: 'main', sizes: bundle.settings.sizes, presets: [], contact: bundle.settings.contact, version: '2' };
  it('saves each settings section with If-Match = the document version and maps the returned document', async () => {
    const p = api.saveSizes(settings, { minW: 50, maxW: 120, minH: 180, maxH: 260 }, [{ w: 80, h: 200 }]);
    const req = await nextRequest(ctrl, (r) => r.method === 'PUT' && r.urlWithParams === '/api/v1/settings/sizes');
    expect(req.request.headers.get('If-Match')).toBe('"2"');
    expect(req.request.body).toEqual({ sizes: { minW: 50, maxW: 120, minH: 180, maxH: 260 }, presets: [{ w: 80, h: 200 }] });
    req.flush({ ...bundle.settings, sizes: { minW: 50, maxW: 120, minH: 180, maxH: 260 }, presets: [{ w: 80, h: 200 }], version: 3 });
    expect((await p).version).toBe('3');

    const c = api.saveContact(settings, { phone: '5', whatsapp: '6', email: 'x@y.co' });
    const r2 = await nextRequest(ctrl, (r) => r.urlWithParams === '/api/v1/settings/contact');
    expect(r2.request.body).toEqual({ phone: '5', whatsapp: '6', email: 'x@y.co' });
    r2.flush({ ...bundle.settings, version: 4 });
    expect((await c).version).toBe('4');
  });

  it('part 18: PUT /settings/messaging with If-Match, the answer carries the messaging section (channel flags included); failedRules surface', async () => {
    const body = { dailyTasksHour: 6, digestEnabled: true, digestEmail: false, customerMessageLang: 'en' as const };
    const p = api.saveMessaging(settings, body);
    const req = await nextRequest(ctrl, (r) => r.method === 'PUT' && r.urlWithParams === '/api/v1/settings/messaging');
    expect(req.request.headers.get('If-Match')).toBe('"2"');
    expect(req.request.body).toEqual(body);
    req.flush({ ...bundle.settings, messaging: { ...body, whatsappEnabled: false, emailEnabled: true }, version: 5 });
    const saved = await p;
    expect(saved.version).toBe('5');
    expect(saved.messaging).toEqual({ ...body, whatsappEnabled: false, emailEnabled: true });
    const bad = api.saveMessaging(settings, { ...body, dailyTasksHour: 30 });
    (await nextRequest(ctrl, (r) => r.urlWithParams === '/api/v1/settings/messaging')).flush(
      { code: 'Settings.MessagingInvalid', title: 't', detail: 'd', failedRules: ['dailyTasksHour'] }, { status: 400, statusText: 'Bad Request' });
    expect(((await bad.catch((x: unknown) => x)) as ApiError).body).toMatchObject({ failedRules: ['dailyTasksHour'] });
  });

  it('surfaces failedRules of a rejected sizes save', async () => {
    const p = api.saveSizes(settings, { minW: 200, maxW: 100, minH: 1, maxH: 2 }, []);
    (await nextRequest(ctrl, (r) => r.urlWithParams === '/api/v1/settings/sizes')).flush(
      { code: 'Settings.SizesInvalid', title: 't', detail: 'd', failedRules: ['order'] }, { status: 400, statusText: 'Bad Request' });
    const e = (await p.catch((x: unknown) => x)) as ApiError;
    expect((e.body as { failedRules: string[] }).failedRules).toEqual(['order']);
  });

  it('creates and updates site projects (order from the caller when the project has none)', async () => {
    const proj = { id: 'p1', sector: 'villas', ar: 'فيلا', en: 'Villa', cityAr: 'ق', cityEn: 'Q', doors: 2, year: 2026, family: 'plain', color: 'white', active: true, version: '3' };
    const dto = { id: 'p1', sector: 'villas', nameAr: 'فيلا', nameEn: 'Villa', cityAr: 'ق', cityEn: 'Q', doors: 2, year: 2026, family: 'plain', color: 'white', active: true, order: 7, version: 4 };
    const c = api.createProject({ ...proj, id: '', version: undefined }, 7);
    const r1 = await nextRequest(ctrl, (r) => r.method === 'POST' && r.urlWithParams === '/api/v1/site-projects');
    expect(r1.request.body).toMatchObject({ nameAr: 'فيلا', order: 7 });
    r1.flush(dto, { status: 201, statusText: 'Created' });
    expect((await c).order).toBe(7);

    const u = api.updateProject(proj, 7);
    const r2 = await nextRequest(ctrl, (r) => r.method === 'PUT' && r.urlWithParams === '/api/v1/site-projects/p1');
    expect(r2.request.headers.get('If-Match')).toBe('"3"');
    r2.flush(dto);
    expect((await u).version).toBe('4');
  });
});
