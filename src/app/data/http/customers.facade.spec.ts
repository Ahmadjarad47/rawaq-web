import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { CustomersFacade } from '../../features/admin/customers/customers.facade';
import { provideCrmHttp } from './crm.providers';
import { nextRequest } from './testing';

const row = (over: object = {}) => ({ id: 'c1', name: 'منى', type: 'individual', phone: '99', status: 'active', createdAt: '2026-01-01T00:00:00Z', version: 2, orders: 3, total: 100, paid: 40, outstanding: 60, ...over });

describe('CustomersFacade over the API (server paging)', () => {
  let ctrl: HttpTestingController;
  let facade: CustomersFacade;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideCrmHttp()] });
    ctrl = TestBed.inject(HttpTestingController);
    facade = TestBed.inject(CustomersFacade);
  });

  it('load() never reads the table (50k customers): no request, the store is just marked loaded', async () => {
    await facade.load();
    expect(facade.loaded()).toBe(true);
    await new Promise((r) => setTimeout(r));
    ctrl.verify();
  });

  it('the list screen reads ONE page; the API total drives the paginator and the rows carry the server totals', async () => {
    const p = facade.openList();
    const req = await nextRequest(ctrl, (r) => r.url === '/api/v1/customers');
    expect(req.request.params.get('status')).toBe('all');
    expect(req.request.params.get('sort')).toBe('name');
    expect(req.request.params.get('page')).toBe('1');
    expect(req.request.params.get('pageSize')).toBe('10');
    expect(req.request.params.has('q')).toBe(false);
    req.flush({ items: [row(), row({ id: 'c2', name: 'علي', version: 3 })], page: 1, pageSize: 10, total: 50000 });
    await p;
    expect(facade.pager.total()).toBe(50000);
    expect(facade.pager.rows()[0].stats).toEqual({ orders: 3, total: 100, paid: 40, outstanding: 60 });
    expect(facade.byId('c2')?.name).toBe('علي');
    await new Promise((r) => setTimeout(r));
    ctrl.verify();
  });

  it('search / type / sort go to the server as q, type and sort (page 1); the page change keeps them; a page past the end falls back', async () => {
    const p = facade.openList();
    (await nextRequest(ctrl, (r) => r.url === '/api/v1/customers')).flush({ items: [row()], page: 1, pageSize: 10, total: 100 });
    await p;
    const q = facade.pager.setQuery({ q: ' منى ', type: 'contractor', sort: '-outstanding' });
    const r1 = await nextRequest(ctrl, (r) => r.url === '/api/v1/customers');
    expect(r1.request.params.get('q')).toBe('منى');
    expect(r1.request.params.get('type')).toBe('contractor');
    expect(r1.request.params.get('sort')).toBe('-outstanding');
    expect(r1.request.params.get('page')).toBe('1');
    r1.flush({ items: [row()], page: 1, pageSize: 10, total: 12 });
    await q;
    const pg = facade.pager.setPage(1, 10);
    const r2 = await nextRequest(ctrl, (r) => r.url === '/api/v1/customers');
    expect(r2.request.params.get('page')).toBe('2');
    expect(r2.request.params.get('q')).toBe('منى');
    r2.flush({ items: [], page: 2, pageSize: 10, total: 5 });
    const r3 = await nextRequest(ctrl, (r) => r.url === '/api/v1/customers');
    expect(r3.request.params.get('page')).toBe('1');
    r3.flush({ items: [row()], page: 1, pageSize: 10, total: 5 });
    await pg;
  });

  it('the picker searches /customers/options (q, limit 20, includeId); nothing else is read', async () => {
    const p = facade.options(' منى ', 'c7');
    const req = await nextRequest(ctrl, (r) => r.url === '/api/v1/customers/options');
    expect(req.request.params.get('q')).toBe('منى');
    expect(req.request.params.get('limit')).toBe('20');
    expect(req.request.params.get('includeId')).toBe('c7');
    req.flush([{ id: 'c7', name: 'منى', phone: '99', status: 'active' }]);
    expect(await p).toEqual([{ id: 'c7', name: 'منى', phone: '99', status: 'active' }]);
    ctrl.verify();
  });

  it('a live refresh re-reads only the current page when the screen is open, nothing when it never opened', async () => {
    await facade.refresh();
    ctrl.verify();
    const p = facade.openList();
    (await nextRequest(ctrl, (r) => r.url === '/api/v1/customers')).flush({ items: [row()], page: 1, pageSize: 10, total: 1 });
    await p;
    const rf = facade.refresh();
    (await nextRequest(ctrl, (r) => r.url === '/api/v1/customers')).flush({ items: [row({ name: 'جديد' })], page: 1, pageSize: 10, total: 1 });
    await rf;
    expect(facade.pager.rows()[0].name).toBe('جديد');
  });
});
