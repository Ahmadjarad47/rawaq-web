import { HttpClient, HttpContext, HttpErrorResponse, HttpRequest, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { ApiError } from './api-client';
import { DEFAULT_TIMEOUT_MS, FILE_TIMEOUT_MS, REFRESH_TIMEOUT_MS, REQUEST_TIMEOUT, timeoutFor, timeoutInterceptor } from './timeout.interceptor';

const budget = (ms: number) => ({ context: new HttpContext().set(REQUEST_TIMEOUT, ms) });
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('timeoutFor', () => {
  it('uses the default budget, a shorter one for the session refresh, and any per-request override', () => {
    expect(timeoutFor(new HttpRequest('GET', '/api/v1/orders'))).toBe(DEFAULT_TIMEOUT_MS);
    expect(timeoutFor(new HttpRequest('POST', '/api/v1/auth/refresh', null))).toBe(REFRESH_TIMEOUT_MS);
    expect(timeoutFor(new HttpRequest('GET', '/api/v1/orders/1/pdf', budget(FILE_TIMEOUT_MS)))).toBe(FILE_TIMEOUT_MS);
    expect(timeoutFor(new HttpRequest('GET', '/api/v1/x', budget(0)))).toBe(0);
    expect(REFRESH_TIMEOUT_MS).toBeLessThan(DEFAULT_TIMEOUT_MS);
  });
});

describe('timeoutInterceptor', () => {
  let http: HttpClient;
  let ctrl: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(withInterceptors([timeoutInterceptor])), provideHttpClientTesting()] });
    http = TestBed.inject(HttpClient);
    ctrl = TestBed.inject(HttpTestingController);
  });

  const watch = (o: ReturnType<HttpClient['get']>) => {
    const r: { body?: unknown; err?: unknown } = {};
    o.subscribe({ next: (b) => (r.body = b), error: (e) => (r.err = e) });
    return r;
  };

  it('fails a hung request after its budget as a status-0 network error and cancels it', async () => {
    const r = watch(http.get('/api/v1/orders', budget(30)));
    const req = ctrl.expectOne('/api/v1/orders');
    await wait(5);
    expect(r.err).toBeUndefined();
    await wait(60);
    expect(r.err).toBeInstanceOf(HttpErrorResponse);
    const a = ApiError.from(r.err);
    expect(a.status).toBe(0);
    expect(a.code).toBe('Network.Unreachable');
    expect((r.err as HttpErrorResponse).statusText).toBe('Timeout');
    expect(req.cancelled).toBe(true);
  });

  it('lets an answer that arrives in time through untouched', async () => {
    const r = watch(http.get('/api/v1/orders', budget(50)));
    ctrl.expectOne('/api/v1/orders').flush([{ id: 'o1' }]);
    await wait(80);
    expect(r.body).toEqual([{ id: 'o1' }]);
    expect(r.err).toBeUndefined();
  });

  it('0 disables the timeout', async () => {
    const r = watch(http.get('/api/v1/never', budget(0)));
    await wait(30);
    expect(r.err).toBeUndefined();
    ctrl.expectOne('/api/v1/never').flush('ok');
    expect(r.body).toBe('ok');
  });

  it('passes real HTTP errors through unchanged', () => {
    const r = watch(http.get('/api/v1/orders'));
    ctrl.expectOne('/api/v1/orders').flush({ code: 'Orders.NotFound' }, { status: 404, statusText: 'Not Found' });
    expect(ApiError.from(r.err).code).toBe('Orders.NotFound');
  });
});
