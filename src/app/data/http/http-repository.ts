import { Repository } from '../ports/repository';
import { ApiClient, ApiError } from './api-client';

export interface PagedList<T> { items: T[]; page: number; pageSize: number; total: number }
export interface CursorPage<T> { items: T[]; nextCursor: string | null; hasMore: boolean }

export interface HttpRepositoryConfig<T, D> {
  /** collection path under /api/v1, e.g. `/customers` */
  path: string;
  /** SPA entity → request body (default: the entity minus the read-only `version`) */
  toDto?: (e: T) => unknown;
  /** response DTO → SPA entity (default: the DTO minus `version`) */
  fromDto?: (d: D) => T;
  pageSize?: number;
  /** extra fixed query params for list (filters, `sort`) */
  query?: Record<string, string | number | boolean>;
}

const MAX_PAGES = 1000;

/** `Repository<T>` over the .NET API. Server versions (xmin) live in a per-id map and drive If-Match. */
export class HttpRepository<T extends { id: string }, D extends { id: string; version?: number | string } = T & { version?: number }>
  implements Repository<T>
{
  private readonly versions = new Map<string, string>();
  constructor(private readonly api: ApiClient, private readonly cfg: HttpRepositoryConfig<T, D>) {}

  version(id: string): string | undefined { return this.versions.get(id); }

  private fromDto(d: D): T {
    const { version, ...rest } = d as D & { version?: number | string };
    const e = this.cfg.fromDto ? this.cfg.fromDto(d) : (rest as unknown as T);
    if (version !== undefined && version !== null) this.versions.set(e.id, String(version));
    return e;
  }
  private toDto(e: T): unknown {
    if (this.cfg.toDto) return this.cfg.toDto(e);
    const { version: _v, ...rest } = e as T & { version?: unknown };
    return rest;
  }
  private url(id: string): string { return `${this.cfg.path}/${encodeURIComponent(id)}`; }

  /** pages through PagedList (page/pageSize/total) or CursorPage (after/limit/hasMore); a bare array is accepted too */
  async list(): Promise<T[]> {
    const size = this.cfg.pageSize ?? 200;
    const out: T[] = [];
    let page = 1;
    let after: string | null = null;
    for (let i = 0; i < MAX_PAGES; i++) {
      const params: Record<string, string | number | boolean> = { ...this.cfg.query, ...(after ? { after, limit: size } : { page, pageSize: size }) };
      const r = await this.api.get<PagedList<D> | CursorPage<D> | D[]>(this.cfg.path, params);
      if (Array.isArray(r)) { out.push(...r.map((d) => this.fromDto(d))); break; }
      out.push(...r.items.map((d) => this.fromDto(d)));
      if ('hasMore' in r) {
        if (!r.hasMore || !r.nextCursor) break;
        after = r.nextCursor;
      } else {
        if (r.items.length === 0 || out.length >= r.total) break;
        page = r.page + 1;
      }
    }
    return out;
  }

  /** ONE server page (`page`/`pageSize` 1-based, max 200) with the filters in `params` on top of the configured query; versions are remembered like `list()` */
  async page(params: Record<string, string | number | boolean | null | undefined>, page: number, pageSize: number): Promise<{ items: T[]; total: number }> {
    const r = await this.api.get<PagedList<D>>(this.cfg.path, { ...this.cfg.query, ...params, page, pageSize });
    return { items: r.items.map((d) => this.fromDto(d)), total: r.total };
  }

  async get(id: string): Promise<T | undefined> {
    try {
      const r = await this.api.request<D>('GET', this.url(id));
      const e = this.fromDto(r.body);
      if (r.etag) this.versions.set(e.id, r.etag);
      return e;
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) return undefined;
      throw e;
    }
  }

  /** POST when the server has no version for this id yet, else PUT with If-Match */
  async save(entity: T): Promise<T> {
    const known = this.versions.get(entity.id);
    const r = known === undefined
      ? await this.api.request<D>('POST', this.cfg.path, { body: this.toDto(entity) })
      : await this.api.request<D>('PUT', this.url(entity.id), { body: this.toDto(entity), ifMatch: known });
    // 204 / empty body: fetch the entity to learn the new version
    if (r.body === null || r.body === undefined || (r.body as unknown) === '') return (await this.get(entity.id)) ?? entity;
    const saved = this.fromDto(r.body);
    if (r.etag) this.versions.set(saved.id, r.etag);
    return saved;
  }

  async remove(id: string): Promise<void> {
    if (!this.versions.has(id)) await this.get(id); // learn the version (404 = already gone)
    const v = this.versions.get(id);
    try {
      await this.api.delete(this.url(id), v !== undefined ? { ifMatch: v } : {});
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 404)) throw e;
    }
    this.versions.delete(id);
  }

  async replaceAll(_items: T[]): Promise<void> {
    throw new Error(`HttpRepository(${this.cfg.path}): replaceAll is not supported over HTTP (seed/import is server-side)`);
  }
}
