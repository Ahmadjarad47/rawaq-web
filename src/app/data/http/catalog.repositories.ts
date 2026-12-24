import { TokenStore } from '../../core/auth/token-store';
import { CostProfile } from '../../domain/accounting/accounting';
import { Bom } from '../../domain/bom/bom';
import { Product } from '../../domain/catalog/product';
import { Repository } from '../ports/repository';
import { ApiClient, ApiError } from './api-client';
import {
  BomDto, BomSummaryDto, CostProfileDto, CostRowDto, ProductDto, PublicProductDto,
  bomFromDto, bomToBody, costFromDto, costToBody, productFromDto, productIdOfBom, productIdOfCost, productToBody,
} from './catalog.mapper';
import { HttpRepository } from './http-repository';

/** Products. Signed in: the admin list (all products, versions for If-Match); anonymous (public site, prerender): the active catalogue. */
export class ProductsHttpRepository implements Repository<Product> {
  /** the prerendered public list rides TransferState (EntityStore) so the first client render matches the server's */
  readonly key = 'products';
  private readonly admin: HttpRepository<Product, ProductDto>;
  /**
   * @param fallback used when the anonymous read cannot reach the API (network error): the prerender at build time passes the seed
   *   catalogue so a build without a running API still succeeds (the browser refetches on load, so it never keeps the fallback)
   */
  constructor(private readonly api: ApiClient, private readonly tokens: TokenStore, private readonly fallback?: () => Promise<Product[]>) {
    this.admin = new HttpRepository<Product, ProductDto>(api, { path: '/products', fromDto: productFromDto, toDto: productToBody });
  }
  async list(): Promise<Product[]> {
    if (this.tokens.token()) return this.admin.list();
    try {
      return (await this.api.getFresh<PublicProductDto[]>('/public/products')).map(productFromDto);
    } catch (e) {
      if (this.fallback && e instanceof ApiError && e.status === 0) {
        console.warn('[rawaq] public products unavailable, using the seed catalogue'); // the deploy build looks for this line (Dockerfile)
        return this.fallback();
      }
      throw e;
    }
  }
  /** one product with its full media (photos cover first, the model); anonymous: `GET /public/products/{idOrSlug}` (active only, R14 photos), undefined when not found */
  async get(id: string): Promise<Product | undefined> {
    if (this.tokens.token()) return this.admin.get(id);
    try {
      return productFromDto(await this.api.get<PublicProductDto>(`/public/products/${encodeURIComponent(id)}`));
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) return undefined;
      throw e;
    }
  }
  save(p: Product): Promise<Product> { return this.admin.save(p); }
  remove(id: string): Promise<void> { return this.admin.remove(id); }
  replaceAll(items: Product[]): Promise<void> { return this.admin.replaceAll(items); }
}

/**
 * Cost profiles and BOMs are keyed by product on the server (PUT/DELETE /<path>/{productId}); the SPA ids are `cp-<productId>` / `bom-<productId>`.
 * Save is an upsert: no `If-Match` while the server has none (201), the remembered version once it has one (200).
 * Reading needs `accounting.view` / `bom.view`: without it the list is simply empty.
 */
abstract class ByProductRepository<T extends { id: string; productId: string }, D extends { productId: string; version?: number | string | null }>
  implements Repository<T>
{
  protected readonly versions = new Map<string, string>();
  protected constructor(protected readonly api: ApiClient, private readonly path: string) {}
  protected abstract fromDto(d: D): T;
  protected abstract toBody(e: T): unknown;
  protected abstract productIdOf(id: string): string;
  protected abstract fetchAll(): Promise<T[]>;

  protected remember(productId: string, version: number | string | null | undefined): void {
    if (version !== null && version !== undefined) this.versions.set(productId, String(version));
  }

  async list(): Promise<T[]> {
    try { return await this.fetchAll(); } catch (e) {
      if (e instanceof ApiError && e.status === 403) return [];
      throw e;
    }
  }
  async get(id: string): Promise<T | undefined> { return (await this.list()).find((x) => x.id === id); }
  async save(e: T): Promise<T> {
    const r = await this.api.request<D>('PUT', `${this.path}/${encodeURIComponent(e.productId)}`, { body: this.toBody(e), ifMatch: this.versions.get(e.productId) });
    const saved = this.fromDto(r.body);
    this.remember(saved.productId, r.body.version ?? r.etag);
    return saved;
  }
  async remove(id: string): Promise<void> {
    const pid = this.productIdOf(id);
    const v = this.versions.get(pid);
    try {
      await this.api.delete(`${this.path}/${encodeURIComponent(pid)}`, v !== undefined ? { ifMatch: v } : {});
    } catch (e) { if (!(e instanceof ApiError && e.status === 404)) throw e; }
    this.versions.delete(pid);
  }
  async replaceAll(): Promise<void> { throw new Error(`${this.path}: replaceAll is not supported over HTTP`); }
}

export class CostProfilesHttpRepository extends ByProductRepository<CostProfile, CostProfileDto> {
  constructor(api: ApiClient) { super(api, '/cost-profiles'); }
  protected fromDto(d: CostProfileDto): CostProfile { return costFromDto(d); }
  protected toBody(c: CostProfile): unknown { return costToBody(c); }
  protected productIdOf(id: string): string { return productIdOfCost(id); }
  /** one row per product; rows without a profile (`version: null`) are not profiles (the screens show zeros for them) */
  protected async fetchAll(): Promise<CostProfile[]> {
    const rows = await this.api.get<CostRowDto[]>('/cost-profiles');
    const out: CostProfile[] = [];
    for (const r of rows) {
      if (r.version === null || r.version === undefined) continue;
      this.remember(r.productId, r.version);
      out.push(costFromDto(r));
    }
    return out;
  }
}

export class BomsHttpRepository extends ByProductRepository<Bom, BomDto> {
  constructor(api: ApiClient) { super(api, '/boms'); }
  protected fromDto(d: BomDto): Bom { return bomFromDto(d); }
  protected toBody(b: Bom): unknown { return bomToBody(b); }
  protected productIdOf(id: string): string { return productIdOfBom(id); }
  /** one call: `GET /boms?include=lines` answers every BOM with its lines (no per-BOM GET) */
  protected async fetchAll(): Promise<Bom[]> {
    const rows = await this.api.get<BomSummaryDto[]>('/boms', { include: 'lines' });
    return rows.map((h) => { this.remember(h.productId, h.version); return bomFromDto(h); });
  }
}
