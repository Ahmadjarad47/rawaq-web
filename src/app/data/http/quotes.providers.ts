import { EnvironmentProviders, makeEnvironmentProviders } from '@angular/core';
import { QUOTES } from '../ports/quotes.tokens';
import { FeedRepository } from './feed-repository';
import { Quote } from '../../domain/quotes/quote';

/** Quotes over the API: the repository is an empty feed on purpose: QuotesFacade pages the admin list from the server (QuotesApi.list); writes are facade commands (status, convert, delete). */
export function provideQuotesHttp(): EnvironmentProviders {
  return makeEnvironmentProviders([{ provide: QUOTES, useFactory: () => new FeedRepository<Quote>(async () => []) }]);
}
