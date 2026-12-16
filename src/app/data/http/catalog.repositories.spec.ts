import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { TokenStore } from '../../core/auth/token-store';
import { Bom } from '../../domain/bom/bom';
import { ApiClient } from './api-client';
import { BomsHttpRepository, CostProfilesHttpRepository, ProductsHttpRepository } from './catalog.repositories';
import { nextRequest } from './testing';

const pub = { id: 'p1', slug: 'pvc-plain-door', type: 'PVC', family: 'plain', name: 'باب', nameEn: 'Door', width: 90, height: 210, price: 100, colors: ['white'], description: null };

describe('catalog http repositories', () => {
  let api: ApiClient;
  let tokens: TokenStore;
  let ctrl: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(ApiClient);
    tokens = TestBed.inject(TokenStore);
    ctrl = TestBed.inject(HttpTestingController);
  });

  describe('products', () => {
    it('reads the public catalogue anonymously and the admin list (paged, with inactive) when signed in', async () => {
      const repo = new ProductsHttpRepository(api, tokens);
      const a = repo.list();
      (await nextRequest(ctrl, (r) => r.urlWithParams === '/api/v1/public/products')).flush([pub]);
      expect((await a)[0]).toMatchObject({ id: 'p1', slug: 'pvc-plain-door', active: true });

      tokens.set('tok');
      const b = repo.list();
      (await nextRequest(ctrl, (r) => r.url === '/api/v1/products')).flush({
        items: [{ ...pub, active: false, version: 3 }, { ...pub, id: 'p2', slug: 's2', version: 1, active: true }], page: 1, pageSize: 200, total: 2,
      });
      expect((await b).map((p) => p.active)).toEqual([false, true]);
    });

    it('reads one product with its photos and model from the public detail anonymously (undefined on 404), from the admin one when signed in', async () => {
      const repo = new ProductsHttpRepository(api, tokens);
      const photo = { id: 'm1', color: 'white', alt: { ar: 'باب', en: 'Door' }, width: 1200, height: 1600, src: { '480': '/a', '960': '/b', '1600': '/c', jpg: '/d' } };
      const a = repo.get('p1');
      (await nextRequest(ctrl, (r) => r.method === 'GET' && r.url === '/api/v1/public/products/p1')).flush({
        ...pub, media: { cover: photo, photos: [photo], model: { src: '/m/model.glb', size: 900, tintMaterial: 'Leaf' } },
      });
      expect((await a)?.media).toMatchObject({ photos: [{ id: 'm1', color: 'white' }], model: { src: '/m/model.glb', tintMaterial: 'Leaf' } });

      const gone = repo.get('nope');
      (await nextRequest(ctrl, (r) => r.url === '/api/v1/public/products/nope')).flush({ title: 'x' }, { status: 404, statusText: 'Not Found' });
      expect(await gone).toBeUndefined();

      tokens.set('tok');
      const b = repo.get('p1');
      (await nextRequest(ctrl, (r) => r.url === '/api/v1/products/p1')).flush({ ...pub, active: false, version: 4 });
      expect((await b)?.active).toBe(false);
    });

    it('creates with POST, then updates with PUT + If-Match = the server version', async () => {
      tokens.set('tok');
      const repo = new ProductsHttpRepository(api, tokens);
      const create = repo.save({ id: 'tmp', type: 'PVC', family: 'plain', name: 'جديد', nameEn: 'New', width: 90, height: 210, price: 50, colors: ['white'], active: true });
      const r1 = await nextRequest(ctrl, (r) => r.method === 'POST' && r.url === '/api/v1/products');
      expect(r1.request.body).toMatchObject({ name: 'جديد', description: null });
      expect('id' in (r1.request.body as object)).toBe(false);
      r1.flush({ ...pub, id: 'srv-1', slug: 'new', active: true, version: 1 }, { status: 201, statusText: 'Created' });
      const saved = await create;
      expect(saved.id).toBe('srv-1');

      const upd = repo.save({ ...saved, price: 60 });
      const r2 = await nextRequest(ctrl, (r) => r.method === 'PUT' && r.url === '/api/v1/products/srv-1');
      expect(r2.request.headers.get('If-Match')).toBe('"1"');
      r2.flush({ ...pub, id: 'srv-1', slug: 'new', price: 60, active: true, version: 2 });
      expect((await upd).price).toBe(60);
    });
  });

  describe('cost profiles', () => {
    const row = (productId: string, version: number | null) => ({ productId, hasProfile: version !== null, materialCost: 10, laborCost: 4, overheadPct: 8, version });
    it('lists only products that have a profile and upserts: no If-Match first, then the remembered version', async () => {
      const repo = new CostProfilesHttpRepository(api);
      const l = repo.list();
      (await nextRequest(ctrl, (r) => r.url === '/api/v1/cost-profiles')).flush([row('p1', 2), row('p2', null)]);
      const list = await l;
      expect(list.map((c) => c.id)).toEqual(['cp-p1']);

      const s1 = repo.save({ id: 'cp-p2', productId: 'p2', materialCost: 5, laborCost: 2, overheadPct: 0 });
      const r1 = await nextRequest(ctrl, (r) => r.method === 'PUT' && r.url === '/api/v1/cost-profiles/p2');
      expect(r1.request.headers.has('If-Match')).toBe(false);
      expect(r1.request.body).toEqual({ materialCost: 5, laborCost: 2, overheadPct: 0 });
      r1.flush({ productId: 'p2', materialCost: 5, laborCost: 2, overheadPct: 0, unitCost: 7, version: 1 }, { status: 201, statusText: 'Created' });
      await s1;

      const s2 = repo.save({ ...list[0], laborCost: 9 });
      const r2 = await nextRequest(ctrl, (r) => r.url === '/api/v1/cost-profiles/p1');
      expect(r2.request.headers.get('If-Match')).toBe('"2"');
      r2.flush({ productId: 'p1', materialCost: 10, laborCost: 9, overheadPct: 8, version: 3 });
      expect((await s2).laborCost).toBe(9);

      const s3 = repo.save({ ...list[0], laborCost: 1 }); // the version moved on to 3
      const r3 = await nextRequest(ctrl, (r) => r.url === '/api/v1/cost-profiles/p1');
      expect(r3.request.headers.get('If-Match')).toBe('"3"');
      r3.flush({ productId: 'p1', materialCost: 10, laborCost: 1, overheadPct: 8, version: 4 });
      await s3;
    });

    it('an unauthorised reader (403) simply gets no profiles; remove ignores 404', async () => {
      const repo = new CostProfilesHttpRepository(api);
      const l = repo.list();
      (await nextRequest(ctrl, (r) => r.url === '/api/v1/cost-profiles')).flush({ code: 'Auth.Forbidden' }, { status: 403, statusText: 'Forbidden' });
      expect(await l).toEqual([]);

      const d = repo.remove('cp-p9');
      const req = await nextRequest(ctrl, (r) => r.method === 'DELETE' && r.url === '/api/v1/cost-profiles/p9');
      expect(req.request.headers.has('If-Match')).toBe(false);
      req.flush(null, { status: 404, statusText: 'Not Found' });
      await d;
    });
  });

  describe('boms', () => {
    const minutes = { cutting: 10, assembly: 20, finishing: 5, packing: 3 };
    it('reads every BOM with its lines in ONE call (include=lines); saves the whole BOM with If-Match', async () => {
      const repo = new BomsHttpRepository(api);
      const l = repo.list();
      const first = await nextRequest(ctrl, (r) => r.url === '/api/v1/boms');
      expect(first.request.params.get('include')).toBe('lines');
      first.flush([
        { productId: 'p1', productName: 'a', lineCount: 1, processMinutes: minutes, version: 4, lines: [{ lineNo: 1, itemId: 'i1', qtyPerDoor: 2, wastePct: 5 }] },
        { productId: 'p2', productName: 'b', lineCount: 0, processMinutes: minutes, version: 2, lines: [] },
      ]);
      const list = await l;
      expect(list.map((b) => [b.id, b.lines.length])).toEqual([['bom-p1', 1], ['bom-p2', 0]]);
      ctrl.verify(); // no per-BOM request

      const bom: Bom = { ...list[0], lines: [...list[0].lines, { itemId: 'i2', qtyPerDoor: 1, wastePct: 0 }] };
      const s = repo.save(bom);
      const req = await nextRequest(ctrl, (r) => r.method === 'PUT' && r.url === '/api/v1/boms/p1');
      expect(req.request.headers.get('If-Match')).toBe('"4"');
      expect((req.request.body as { lines: unknown[] }).lines).toHaveLength(2);
      req.flush({ productId: 'p1', lines: bom.lines, processMinutes: minutes, version: 5 });
      expect((await s).lines).toHaveLength(2);
    });
  });
});
