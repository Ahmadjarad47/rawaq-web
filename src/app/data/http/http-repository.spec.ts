import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { ApiClient, ApiError } from './api-client';
import { HttpRepository } from './http-repository';
import { nextRequest } from './testing';

interface Thing { id: string; name: string }
type ThingDto = { id: string; name: string; version?: number };

describe('HttpRepository', () => {
  let ctrl: HttpTestingController;
  let repo: HttpRepository<Thing, ThingDto>;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    ctrl = TestBed.inject(HttpTestingController);
    repo = new HttpRepository<Thing, ThingDto>(TestBed.inject(ApiClient), { path: '/things' });
  });

  it('list() pages through PagedList with pageSize 200', async () => {
    const p = repo.list();
    const r1 = await nextRequest(ctrl, (r) => r.urlWithParams === '/api/v1/things?page=1&pageSize=200');
    r1.flush({ items: [{ id: 'a', name: 'A', version: 1 }, { id: 'b', name: 'B', version: 2 }], page: 1, pageSize: 200, total: 3 });
    const r2 = await nextRequest(ctrl, (r) => r.urlWithParams === '/api/v1/things?page=2&pageSize=200');
    r2.flush({ items: [{ id: 'c', name: 'C', version: 3 }], page: 2, pageSize: 200, total: 3 });
    const all = await p;
    expect(all.map((x) => x.id)).toEqual(['a', 'b', 'c']);
    expect('version' in all[0]).toBe(false);
    expect(repo.version('b')).toBe('2');
    ctrl.verify();
  });

  it('list() follows CursorPage', async () => {
    const p = repo.list();
    (await nextRequest(ctrl, (r) => r.urlWithParams === '/api/v1/things?page=1&pageSize=200')).flush({ items: [{ id: 'a', name: 'A' }], nextCursor: 'c1', hasMore: true });
    (await nextRequest(ctrl, (r) => r.urlWithParams === '/api/v1/things?after=c1&limit=200')).flush({ items: [{ id: 'b', name: 'B' }], nextCursor: null, hasMore: false });
    expect((await p).map((x) => x.id)).toEqual(['a', 'b']);
  });

  it('save(): POST for a new entity, then PUT with If-Match from the returned version', async () => {
    const p = repo.save({ id: 'n1', name: 'New' });
    const post = await nextRequest(ctrl, (r) => r.method === 'POST');
    expect(post.request.url).toBe('/api/v1/things');
    expect(post.request.headers.has('If-Match')).toBe(false);
    post.flush({ id: 'n1', name: 'New', version: 10 });
    expect(await p).toEqual({ id: 'n1', name: 'New' });

    const p2 = repo.save({ id: 'n1', name: 'Renamed' });
    const put = await nextRequest(ctrl, (r) => r.method === 'PUT');
    expect(put.request.url).toBe('/api/v1/things/n1');
    expect(put.request.headers.get('If-Match')).toBe('"10"');
    put.flush({ id: 'n1', name: 'Renamed' }, { headers: { ETag: '"11"' } });
    await p2;
    expect(repo.version('n1')).toBe('11');
  });

  it('save() uses the ETag header when the body carries no version', async () => {
    const p = repo.save({ id: 'x', name: 'X' });
    (await nextRequest(ctrl, (r) => r.method === 'POST')).flush({ id: 'x', name: 'X' }, { headers: { ETag: 'W/"7"' } });
    await p;
    expect(repo.version('x')).toBe('7');
  });

  it('remove() sends DELETE with If-Match', async () => {
    const l = repo.list();
    (await nextRequest(ctrl, () => true)).flush({ items: [{ id: 'a', name: 'A', version: 5 }], page: 1, pageSize: 200, total: 1 });
    await l;
    const p = repo.remove('a');
    const del = await nextRequest(ctrl, (r) => r.method === 'DELETE');
    expect(del.request.url).toBe('/api/v1/things/a');
    expect(del.request.headers.get('If-Match')).toBe('"5"');
    del.flush(null, { status: 204, statusText: 'No Content' });
    await p;
    expect(repo.version('a')).toBeUndefined();
  });

  it('maps problem+json to ApiError', async () => {
    const p = repo.save({ id: 'z', name: 'Z' });
    (await nextRequest(ctrl, (r) => r.method === 'POST')).flush(
      { title: 'تعارض', detail: 'الاسم مستخدم', code: 'Conflict.Duplicate', status: 409 },
      { status: 409, statusText: 'Conflict', headers: { 'Content-Type': 'application/problem+json' } },
    );
    const e = await p.catch((x) => x);
    expect(e).toBeInstanceOf(ApiError);
    expect(e).toMatchObject({ status: 409, code: 'Conflict.Duplicate', title: 'تعارض', detail: 'الاسم مستخدم' });
  });

  it('replaceAll is not supported', async () => {
    await expect(repo.replaceAll([])).rejects.toThrow(/not supported/);
  });
});
