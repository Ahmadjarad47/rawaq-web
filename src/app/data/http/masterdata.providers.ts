import { EnvironmentProviders, inject, makeEnvironmentProviders } from '@angular/core';
import { LOOKUPS, SETTINGS, SITE_PROJECTS } from '../ports/lookups.tokens';
import { FeedRepository } from './feed-repository';
import { MasterDataApi } from './masterdata.api';

/**
 * Master data over the API. The tokens read the public bundle (anonymous, works while prerendering and before sign-in); the admin pages
 * then call the facades' `loadAdmin()` to swap in the admin lists (uuids + versions) and write through the facade commands.
 */
export function provideMasterDataHttp(): EnvironmentProviders {
  return makeEnvironmentProviders([
    { provide: LOOKUPS, useFactory: () => { const a = inject(MasterDataApi); return new FeedRepository(async () => (await a.bundle()).lookups); } },
    { provide: SETTINGS, useFactory: () => { const a = inject(MasterDataApi); return new FeedRepository(async () => [(await a.bundle()).settings]); } },
    { provide: SITE_PROJECTS, useFactory: () => { const a = inject(MasterDataApi); return new FeedRepository(async () => (await a.bundle()).projects); } },
  ]);
}
