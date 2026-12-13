import { Injectable, inject } from '@angular/core';
import { SEARCH_MAX_LENGTH, SearchGroupType, SearchResult, cleanResult } from '../../domain/search/search';
import { ApiClient } from './api-client';

/** the options of one search: hits per group (1..10, server default 5) and an optional set of groups */
export interface SearchOptions { limit?: number; types?: readonly SearchGroupType[] }

/**
 * Global search (docs/modules/14-search.md): `GET /search?q=&limit=&types=` answers the groups the user may view, each with a few hits.
 * Any signed-in user may call it (no groups → `groups: []`); 400 `Search.Invalid` for a text under 2 or over 100 characters.
 */
@Injectable({ providedIn: 'root' })
export class SearchApi {
  private readonly api = inject(ApiClient);

  async search(q: string, o: SearchOptions = {}): Promise<SearchResult> {
    const text = q.trim().slice(0, SEARCH_MAX_LENGTH);
    const limit = o.limit === undefined ? undefined : Math.min(10, Math.max(1, Math.round(o.limit)));
    const r = await this.api.get<SearchResult>('/search', { q: text, limit, types: o.types?.length ? o.types.join(',') : undefined });
    return cleanResult(r);
  }
}
