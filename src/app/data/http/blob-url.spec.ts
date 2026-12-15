import { HttpClient, HttpContext, HttpContextToken, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from './api-client';
import { cachedBlobUrl } from './blob-url';

describe('cachedBlobUrl', () => {
  let ctrl: HttpTestingController;
  let http: HttpClient;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    ctrl = TestBed.inject(HttpTestingController);
    http = TestBed.inject(HttpClient);
    let n = 0;
    URL.createObjectURL = vi.fn(() => `blob:test/${++n}`);
  });

  it('GETs a blob with the given context once per key; another key is another request', async () => {
    const TOKEN = new HttpContextToken<number>(() => 0);
    const cache = new Map<string, Promise<string>>();
    const a = cachedBlobUrl(http, cache, 'k1', '/api/v1/x/1', new HttpContext().set(TOKEN, 42));
    const b = cachedBlobUrl(http, cache, 'k1', '/api/v1/x/1');
    expect(b).toBe(a);
    const req = ctrl.expectOne('/api/v1/x/1');
    expect(req.request.responseType).toBe('blob');
    expect(req.request.context.get(TOKEN)).toBe(42);
    req.flush(new Blob(['x']));
    expect(await a).toBe('blob:test/1');

    const c = cachedBlobUrl(http, cache, 'k2', '/api/v1/x/2');
    ctrl.expectOne('/api/v1/x/2').flush(new Blob(['y']));
    expect(await c).toBe('blob:test/2');
    ctrl.verify();
  });

  it('rejects a failure as an ApiError and does not keep it: the next call fetches again', async () => {
    const cache = new Map<string, Promise<string>>();
    const failed = cachedBlobUrl(http, cache, 'k', '/api/v1/x');
    ctrl.expectOne('/api/v1/x').flush(new Blob([]), { status: 404, statusText: 'Not Found' });
    const e = await failed.catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ApiError);
    expect((e as ApiError).status).toBe(404);
    expect(cache.has('k')).toBe(false);

    const again = cachedBlobUrl(http, cache, 'k', '/api/v1/x');
    ctrl.expectOne('/api/v1/x').flush(new Blob(['z']));
    expect(await again).toBe('blob:test/1');
  });
});
