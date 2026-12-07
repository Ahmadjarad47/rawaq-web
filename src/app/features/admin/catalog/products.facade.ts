import { Injectable, inject } from '@angular/core';
import { TokenStore } from '../../../core/auth/token-store';
import { DATA_MODE } from '../../../data/data.config';
import { PRODUCTS } from '../../../data/ports/tokens';
import { EntityStore } from '../../../data/entity-store';
import { Product } from '../../../domain/catalog/product';

@Injectable({ providedIn: 'root' })
export class ProductsFacade extends EntityStore<Product> {
  private readonly tokens = DATA_MODE === 'http' ? inject(TokenStore) : null;
  private adminP?: Promise<void>;
  constructor() { super(inject(PRODUCTS)); }

  /**
   * http: anonymous visitors (public site, prerender) get the active catalogue; once signed in the first `load()` swaps in the admin list
   * (inactive products too, with versions). A list restored from the prerendered page only serves the first render, then it is refetched.
   */
  override load(): Promise<void> {
    if (this.tokens) {
      if (this.tokens.token()) return (this.adminP ??= this.refresh().catch((e) => { this.adminP = undefined; throw e; }));
    }
    return super.load();
  }

  /** a door by its route key: the URL slug (http) or the id (both work, so old links keep working) */
  bySlugOrId(key: string | undefined): Product | undefined {
    return key ? this.items().find((p) => p.slug === key || p.id === key) : undefined;
  }
}
