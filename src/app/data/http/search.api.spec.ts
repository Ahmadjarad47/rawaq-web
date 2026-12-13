import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { ApiError } from './api-client';
import { SearchApi } from './search.api';
import { nextRequest } from './testing';

describe('SearchApi', () => {
  let ctrl: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    ctrl = TestBed.inject(HttpTestingController);
  });

  it('sends the trimmed text, the limit and the groups and keeps the clean groups', async () => {
    const p = TestBed.inject(SearchApi).search('  ORD-2026  ', { limit: 30, types: ['orders', 'customers'] });
    const req = await nextRequest(ctrl, (r) => r.url === '/api/v1/search');
    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('q')).toBe('ORD-2026');
    expect(req.request.params.get('limit')).toBe('10');
    expect(req.request.params.get('types')).toBe('orders,customers');
    req.flush({
      q: 'ORD-2026',
      groups: [
        { type: 'orders', more: true, hits: [{ type: 'order', id: 'o1', title: 'ORD-2026-00001', subtitle: 'x', status: 'pending', route: '/admin/orders?open=o1', match: 'prefix' }] },
        { type: 'future-group', more: false, hits: [{ type: 'x', id: '1', title: 't', route: '/admin/x', match: 'exact' }] },
      ],
    });
    const r = await p;
    expect(r.groups.map((g) => g.type)).toEqual(['orders']);
    expect(r.groups[0].more).toBe(true);
    expect(r.groups[0].hits[0].route).toBe('/admin/orders?open=o1');
    ctrl.verify();
  });

  it('leaves out the optional parameters', async () => {
    const p = TestBed.inject(SearchApi).search('احمد');
    const req = await nextRequest(ctrl, (r) => r.url === '/api/v1/search');
    expect(req.request.params.keys()).toEqual(['q']);
    req.flush({ q: 'احمد', groups: [] });
    expect((await p).groups).toEqual([]);
  });

  it('turns a 400 into an ApiError with the code', async () => {
    const p = TestBed.inject(SearchApi).search('ab');
    const req = await nextRequest(ctrl, (r) => r.url === '/api/v1/search');
    req.flush({ code: 'Search.Invalid', title: 'بحث غير صالح', detail: '', status: 400 }, { status: 400, statusText: 'Bad Request' });
    const e = await p.catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ApiError);
    expect((e as ApiError).code).toBe('Search.Invalid');
  });
});
