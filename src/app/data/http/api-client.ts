import { HttpClient, HttpContext, HttpErrorResponse, HttpHeaders, HttpParams, HttpResponse } from '@angular/common/http';
import { Injectable, InjectionToken, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { FILE_TIMEOUT_MS, REQUEST_TIMEOUT } from './timeout.interceptor';

/** `/api/v1` in the browser (same-origin, proxied); the server build overrides it with an absolute URL (app.config.server.ts) */
export const API_BASE_URL = new InjectionToken<string>('API_BASE_URL', { providedIn: 'root', factory: () => '/api/v1' });

/** problem+json from the API: Arabic `title`/`detail`, stable `code` (`Area.Reason`) */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly title: string,
    readonly detail: string,
    readonly body?: unknown,
  ) {
    super(detail || title || `HTTP ${status}`);
    this.name = 'ApiError';
  }
  static from(e: unknown): ApiError {
    if (e instanceof ApiError) return e;
    if (e instanceof HttpErrorResponse) {
      const b = (typeof e.error === 'object' && e.error !== null ? e.error : {}) as Record<string, unknown>;
      return new ApiError(
        e.status,
        typeof b['code'] === 'string' ? b['code'] : e.status === 0 ? 'Network.Unreachable' : `Http.${e.status}`,
        typeof b['title'] === 'string' ? b['title'] : e.statusText,
        typeof b['detail'] === 'string' ? b['detail'] : '',
        e.error,
      );
    }
    return new ApiError(0, 'Client.Unknown', String(e), '');
  }
}

export type QueryParams = Record<string, string | number | boolean | null | undefined>;
export interface RequestOptions {
  params?: QueryParams;
  /** sends `If-Match: "<version>"` */
  ifMatch?: string | number;
  body?: unknown;
  headers?: Record<string, string>;
  withCredentials?: boolean;
  /** fetch cache mode; `no-cache` = ask the server every time (a cheap 304 when nothing changed) */
  cache?: RequestCache;
}
export interface ApiResponse<T> {
  body: T;
  status: number;
  /** the opaque version from the `ETag` header (quotes / `W/` stripped), when present */
  etag: string | null;
}

export const parseEtag = (raw: string | null): string | null => (raw ? raw.replace(/^W\//, '').replace(/^"|"$/g, '') : null);

/** Thin typed wrapper over HttpClient. Everything resolves to a Promise (the repositories are promise based). */
@Injectable({ providedIn: 'root' })
export class ApiClient {
  private readonly http = inject(HttpClient);
  private readonly base = inject(API_BASE_URL);

  url(path: string): string {
    return this.base.replace(/\/$/, '') + (path.startsWith('/') ? path : '/' + path);
  }

  async request<T>(method: string, path: string, o: RequestOptions = {}): Promise<ApiResponse<T>> {
    let headers = new HttpHeaders(o.headers ?? {});
    if (o.ifMatch !== undefined) headers = headers.set('If-Match', `"${o.ifMatch}"`);
    let params = new HttpParams();
    for (const [k, v] of Object.entries(o.params ?? {})) if (v !== undefined && v !== null) params = params.set(k, String(v));
    try {
      const r: HttpResponse<T> = await firstValueFrom(
        this.http.request<T>(method, this.url(path), {
          body: o.body, headers, params, observe: 'response', responseType: 'json', withCredentials: o.withCredentials, cache: o.cache,
        }),
      );
      return { body: r.body as T, status: r.status, etag: parseEtag(r.headers.get('ETag')) };
    } catch (e) {
      throw ApiError.from(e);
    }
  }

  /** text/csv and friends (exports) */
  async getText(path: string, params?: QueryParams): Promise<string> {
    let q = new HttpParams();
    for (const [k, v] of Object.entries(params ?? {})) if (v !== undefined && v !== null && v !== '') q = q.set(k, String(v));
    try {
      return await firstValueFrom(this.http.get(this.url(path), { params: q, responseType: 'text', context: new HttpContext().set(REQUEST_TIMEOUT, FILE_TIMEOUT_MS) }));
    } catch (e) {
      throw ApiError.from(e);
    }
  }
  private readonly revalidated = new Map<string, { etag: string; body: unknown }>();
  /**
   * GET that revalidates with the last ETag (`If-None-Match`): a `304` answers the body we already hold (the report endpoints send `ETag` + `private, no-cache`).
   * Keyed by path + query; the first call (or a cache miss) is a plain GET.
   */
  async getRevalidated<T>(path: string, params?: QueryParams): Promise<T> {
    const key = path + '?' + Object.entries(params ?? {}).filter(([, v]) => v !== undefined && v !== null).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join('&');
    const prior = this.revalidated.get(key);
    try {
      const r = await this.request<T>('GET', path, { params, headers: prior ? { 'If-None-Match': `"${prior.etag}"` } : undefined });
      if (r.etag) this.revalidated.set(key, { etag: r.etag, body: r.body });
      return r.body;
    } catch (e) {
      if (prior && e instanceof ApiError && e.status === 304) return prior.body as T;
      throw e;
    }
  }
  /** public content an admin can edit: skips the browser's stale-while-revalidate copy, so a saved change shows on the next page load */
  async getFresh<T>(path: string): Promise<T> { return (await this.request<T>('GET', path, { cache: 'no-cache' })).body; }
  async get<T>(path: string, params?: QueryParams): Promise<T> { return (await this.request<T>('GET', path, { params })).body; }
  async post<T>(path: string, body?: unknown, o: Omit<RequestOptions, 'body'> = {}): Promise<T> { return (await this.request<T>('POST', path, { ...o, body })).body; }
  async put<T>(path: string, body: unknown, o: Omit<RequestOptions, 'body'> = {}): Promise<T> { return (await this.request<T>('PUT', path, { ...o, body })).body; }
  async patch<T>(path: string, body: unknown, o: Omit<RequestOptions, 'body'> = {}): Promise<T> { return (await this.request<T>('PATCH', path, { ...o, body })).body; }
  async delete(path: string, o: Omit<RequestOptions, 'body'> = {}): Promise<void> { await this.request<void>('DELETE', path, o); }
}
