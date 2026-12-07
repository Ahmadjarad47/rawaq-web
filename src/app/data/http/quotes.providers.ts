import { EnvironmentProviders, inject, makeEnvironmentProviders } from '@angular/core';
import { QUOTES } from '../ports/quotes.tokens';
import { FeedRepository } from './feed-repository';
import { QuotesApi } from './quotes.api';

/** Quotes over the API: the admin list is read through the repository (signed in only); writes are facade commands (status, convert, delete). */
export function provideQuotesHttp(): EnvironmentProviders {
  return makeEnvironmentProviders([{ provide: QUOTES, useFactory: () => { const a = inject(QuotesApi); return new FeedRepository(() => a.listAll()); } }]);
}
