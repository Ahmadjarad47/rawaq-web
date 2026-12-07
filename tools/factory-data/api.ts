/**
 * Minimal API client for the tools (Node fetch). Mirrors the web's ApiClient: base `/api/v1`, `Authorization: Bearer <accessToken>` from
 * `POST /auth/login`, `If-Match: "<version>"` taken from the entity's `version` / the response `ETag`, problem+json errors with Arabic detail.
 */

export const DEFAULT_API = process.env['RAWAQ_API'] || 'http://localhost:5055/api/v1';

export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, readonly title: string, readonly detail: string, readonly body?: unknown) {
    super(detail || title || `HTTP ${status}`);
    this.name = 'ApiError';
  }
  /** one printable line: status, code, Arabic message, failed rules */
  describe(): string {
    const b = (this.body ?? {}) as Record<string, unknown>;
    const extra = b['failedRules'] ? ` — القواعد: ${JSON.stringify(b['failedRules'])}` : b['errors'] ? ` — ${JSON.stringify(b['errors'])}` : '';
    return `HTTP ${this.status} ${this.code}${this.message ? ': ' + this.message : ''}${extra}`;
  }
}

/** `http://host:5055` → `http://host:5055/api/v1`; an already complete base is kept */
export const normaliseBase = (base: string): string => {
  const b = base.trim().replace(/\/+$/, '');
  return /\/api\/v\d+$/.test(b) ? b : b + '/api/v1';
};

export const parseEtag = (raw: string | null): string | null => (raw ? raw.replace(/^W\//, '').replace(/^"|"$/g, '') : null);

export interface ApiResponse<T> { body: T; status: number; etag: string | null }
export interface ReqOptions { body?: unknown; ifMatch?: string | number | null; query?: Record<string, string | number | boolean | undefined | null>; anonymous?: boolean }

export class Api {
  readonly base: string;
  private token: string | null = null;
  constructor(base: string = DEFAULT_API, private readonly creds?: { email: string; password: string }) {
    this.base = normaliseBase(base);
  }

  async login(): Promise<void> {
    if (!this.creds) throw new Error('بيانات الدخول غير موجودة: عيّن RAWAQ_EMAIL و RAWAQ_PASSWORD كمتغيرات بيئة.');
    const r = await this.request<{ accessToken: string }>('POST', '/auth/login', { body: this.creds, anonymous: true });
    this.token = r.body.accessToken;
  }

  async request<T>(method: string, path: string, o: ReqOptions = {}, retried = false): Promise<ApiResponse<T>> {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(o.query ?? {})) if (v !== undefined && v !== null) qs.set(k, String(v));
    const url = this.base + (path.startsWith('/') ? path : '/' + path) + (qs.size ? '?' + qs : '');
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (o.body !== undefined) headers['Content-Type'] = 'application/json';
    if (o.ifMatch !== undefined && o.ifMatch !== null) headers['If-Match'] = `"${o.ifMatch}"`;
    if (!o.anonymous && this.token) headers['Authorization'] = `Bearer ${this.token}`;
    let res: Response;
    try {
      res = await fetch(url, { method, headers, body: o.body !== undefined ? JSON.stringify(o.body) : undefined });
    } catch (e) {
      throw new ApiError(0, 'Network.Unreachable', 'تعذّر الوصول إلى الخادم', `${url} — ${(e as Error).message}`);
    }
    if (res.status === 401 && !o.anonymous && this.creds && !retried) {
      await this.login();
      return this.request<T>(method, path, o, true);
    }
    const raw = await res.text();
    let parsed: unknown = undefined;
    if (raw) { try { parsed = JSON.parse(raw); } catch { parsed = raw; } }
    if (!res.ok) {
      const b = (typeof parsed === 'object' && parsed !== null ? parsed : {}) as Record<string, unknown>;
      throw new ApiError(
        res.status, typeof b['code'] === 'string' ? b['code'] : `Http.${res.status}`, typeof b['title'] === 'string' ? b['title'] : res.statusText,
        typeof b['detail'] === 'string' ? b['detail'] : typeof parsed === 'string' ? parsed : '', parsed,
      );
    }
    return { body: parsed as T, status: res.status, etag: parseEtag(res.headers.get('ETag')) };
  }

  async get<T>(path: string, query?: ReqOptions['query'], anonymous = false): Promise<T> { return (await this.request<T>('GET', path, { query, anonymous })).body; }

  /** every page of a `{items,total,page,pageSize}` list (or a bare array) */
  async all<T>(path: string, query: ReqOptions['query'] = {}): Promise<T[]> {
    const out: T[] = [];
    for (let page = 1; page < 1000; page++) {
      const r = await this.get<{ items: T[]; total: number } | T[]>(path, { ...query, page, pageSize: 200 });
      if (Array.isArray(r)) return r;
      out.push(...r.items);
      if (!r.items.length || out.length >= r.total) break;
    }
    return out;
  }
}

/** `--flag`, `--key value`, positionals */
export function parseArgs(argv: string[], valued: string[] = []): { positionals: string[]; flags: Set<string>; values: Record<string, string> } {
  const positionals: string[] = [];
  const flags = new Set<string>();
  const values: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a.startsWith('--')) {
      const k = a.slice(2);
      if (valued.includes(k)) values[k] = argv[++i] ?? '';
      else flags.add(k);
    } else positionals.push(a);
  }
  return { positionals, flags, values };
}
